import type {
  FieldDescriptor,
  FieldFill,
  FillPlanRequest,
  FillPlanResponse,
  SentAnswer,
} from "@applypilot/shared";
import type { Adapter } from "./adapters/types";
import { extractFields } from "./extract";
import { fillField, isFilled, readValue } from "./fill";
import { clearHighlights, highlight } from "./highlight";
import { attachFile, base64ToFile, textFile } from "./upload";

/** How the engine talks to the background worker (injected so the engine is testable). */
export interface Bridge {
  plan(req: FillPlanRequest): Promise<FillPlanResponse>;
  fetchFile(url: string): Promise<{ b64: string; type: string }>;
}

export interface FillSession {
  plan: FillPlanResponse;
  fields: FieldDescriptor[];
  fills: Map<string, FieldFill>;
  failed: Set<string>;
  resumeAttached: boolean;
}

export interface RunOptions {
  mode: "assist" | "auto";
  jobId?: string | null;
  /** Previously handled selectors (multi-page forms, F5.6). */
  skip?: Set<string>;
}

/** One-click apply core: extract → plan → fill → upload → highlight (section 3.2 steps 3–5). */
export async function runFill(
  doc: Document,
  adapter: Adapter,
  bridge: Bridge,
  opts: RunOptions,
): Promise<FillSession> {
  const root = adapter.formRoot(doc) ?? doc.body;
  const fields = extractFields(root, { hint: adapter.hint, skip: opts.skip });
  const info = adapter.jobInfo(doc);
  const plan = await bridge.plan({
    page_url: doc.location.href,
    ats_type: adapter.ats,
    fields,
    job_text: info.description,
    job_title: info.title,
    company: info.company,
    job_id: opts.jobId ?? null,
    mode: opts.mode,
  });
  const fills = new Map(plan.fields.map((f) => [f.selector, f]));
  const failed = new Set<string>();
  let resumeAttached = false;

  for (const field of fields) {
    const fill = fills.get(field.selector);
    if (!fill) continue;
    if (field.type === "file") {
      const input = doc.querySelector<HTMLInputElement>(field.selector);
      if (!input) continue;
      try {
        if (fill.source === "resume" && plan.resume) {
          const { b64, type } = await bridge.fetchFile(plan.resume.url);
          if (attachFile(input, base64ToFile(b64, plan.resume.filename, type))) resumeAttached = true;
          else failed.add(field.selector);
        } else if (fill.source === "generated" && plan.cover_letter) {
          if (!attachFile(input, textFile(plan.cover_letter, "cover-letter.txt"))) failed.add(field.selector);
        }
      } catch {
        failed.add(field.selector);
      }
      continue;
    }
    if (fill.value === null) continue;
    const res = await fillField(doc, field, fill);
    if (!res.ok) failed.add(field.selector);
    // Small pause so React forms settle between fields.
    await new Promise((r) => setTimeout(r, 30));
  }

  clearHighlights(doc);
  for (const field of fields) highlight(doc, field, fills.get(field.selector), failed.has(field.selector));
  return { plan, fields, fills, failed, resumeAttached };
}

/** Check every required field is filled now (F5.7). Returns labels still missing. */
export function missingRequired(doc: Document, session: FillSession): string[] {
  return session.fields
    .filter((f) => f.required)
    .filter((f) => !isFilled(readValue(doc, f)))
    .map((f) => f.label);
}

/** Final values as sent, for the dashboard log (F5.7). */
export function finalAnswers(doc: Document, session: FillSession): SentAnswer[] {
  return session.fields.map((f) => {
    const planned = session.fills.get(f.selector);
    const now = readValue(doc, f);
    const changedByMe = planned && JSON.stringify(planned.value) !== JSON.stringify(now) && f.type !== "file";
    return {
      label: f.label,
      value: now,
      source: changedByMe ? "none" : (planned?.source ?? "none"),
      confidence: changedByMe ? 1 : (planned?.confidence ?? 0),
    };
  });
}

/** Questions I answered by hand that weren't confidently known → teach the answer bank (F1.4). */
export function learnedAnswers(
  doc: Document,
  session: FillSession,
): Array<{ question: string; answer: string }> {
  const out: Array<{ question: string; answer: string }> = [];
  for (const f of session.fields) {
    if (f.type === "file" || f.type === "textarea") continue;
    const planned = session.fills.get(f.selector);
    const wasUnknown =
      !planned || planned.needs_human || planned.value === null || session.failed.has(f.selector);
    if (!wasUnknown) continue;
    const v = readValue(doc, f);
    if (!isFilled(v) || typeof v === "boolean") continue;
    out.push({ question: f.label, answer: Array.isArray(v) ? v.join(", ") : String(v) });
  }
  return out;
}
