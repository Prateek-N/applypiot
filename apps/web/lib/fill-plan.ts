import {
  AUTO_SUBMIT_ATS,
  categorize,
  coerceToOption,
  DEFAULT_SHORT_ANSWER_CHARS,
  type FieldDescriptor,
  type FieldFill,
  type FillPlanRequest,
  type FillPlanResponse,
  HIGHLIGHT_CONFIDENCE,
  isNeverAutoCategory,
  matchAnswerBank,
  matchProfileField,
  type ProfileData,
} from "@applypilot/shared";
import { signedFileUrl } from "@/lib/blob";
import { type BankEntry, getAnswerBank, getProfile, getSettings, logEvent } from "@/lib/data";
import { runGates } from "@/lib/gates";
import { findOrCreateJobForPage, listResumes, pickResume } from "@/lib/jobs";
import { llm, llmConfigured } from "@/lib/llm/llm";
import { FIELD_MAP_SYSTEM, profileBlock } from "@/lib/llm/prompts";
import { LlmFieldMapSchema } from "@/lib/llm/schemas";
import { htmlToPlain, wordCount } from "@/lib/text";
import { answerFreeText, factCheck, generateCoverLetter, type WritingContext } from "@/lib/writing";

const PROFILE_CONFIDENCE = 0.98;

function fill(field: FieldDescriptor, partial: Partial<FieldFill>): FieldFill {
  return {
    selector: field.selector,
    label: field.label,
    value: null,
    confidence: 0,
    source: "none",
    needs_human: false,
    sensitive: false,
    answer_id: null,
    note: null,
    ...partial,
  };
}

/** Put a value into the shape the field needs; null when it can't be made to fit the options. */
function shapeValue(field: FieldDescriptor, value: string): FieldFill["value"] {
  if (field.type === "checkbox") return /^(yes|true|y|1|agree|i agree)$/i.test(value.trim());
  if (field.type === "checkbox_group") {
    const parts = value
      .split(/[,;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const picked = parts.map((p) => coerceToOption(p, field.options)).filter((x): x is string => Boolean(x));
    return picked.length ? picked : null;
  }
  if (["select", "radio", "combobox"].includes(field.type) && field.options.length) {
    return coerceToOption(value, field.options);
  }
  const max = field.maxlength ?? (field.type === "textarea" ? null : DEFAULT_SHORT_ANSWER_CHARS);
  return max ? value.slice(0, max) : value;
}

function salaryInRange(answer: string, min: number | null, max: number | null): boolean {
  if (!min && !max) return false;
  const nums = (answer.replace(/,/g, "").match(/\d+(\.\d+)?k?/gi) ?? []).map((n) =>
    /k$/i.test(n) ? Number.parseFloat(n) * 1000 : Number.parseFloat(n),
  );
  if (!nums.length) return false;
  return nums.every((n) => (!min || n >= min) && (!max || n <= max));
}

function isCoverLetterField(f: FieldDescriptor): boolean {
  return categorize(f.label, f) === "cover_letter";
}

function isResumeField(f: FieldDescriptor): boolean {
  return f.type === "file" && categorize(f.label, f) === "resume";
}

/**
 * Build the fill plan for a page (section 3.2 step 4 / section 9 POST /api/fill/plan):
 * exact profile and answer-bank matches first, then one LLM mapping call for the rest,
 * then cover letter and free-text answers in my tone, then the quality gates.
 */
export async function buildFillPlan(req: FillPlanRequest): Promise<FillPlanResponse> {
  const [profileRow, bank, settings, resumes] = await Promise.all([
    getProfile(),
    getAnswerBank(),
    getSettings(),
    listResumes(),
  ]);
  const jobText = htmlToPlain(req.job_text) || req.job_text;
  const job = await findOrCreateJobForPage({
    jobId: req.job_id,
    url: req.page_url,
    company: req.company,
    title: req.job_title,
    description: jobText,
    ats: req.ats_type,
  });
  const profile: ProfileData = profileRow.data;
  const description = job.description || jobText;
  await logEvent("fill_started", job.id, { mode: req.mode, fields: req.fields.length });

  const fills = new Map<string, FieldFill>();
  const pendingLlm: FieldDescriptor[] = [];
  const freeText: FieldDescriptor[] = [];
  const coverFields: FieldDescriptor[] = [];
  const resume = pickResume(resumes, job.title, description);

  for (const field of req.fields) {
    const cat = categorize(field.label, field);

    if (isResumeField(field)) {
      fills.set(
        field.selector,
        resume
          ? fill(field, { value: resume.filename, confidence: 1, source: "resume" })
          : fill(field, { needs_human: true, note: "No resume uploaded" }),
      );
      continue;
    }
    if (isCoverLetterField(field)) {
      coverFields.push(field);
      continue;
    }
    if (isNeverAutoCategory(cat)) {
      // Legal / criminal / clearance: never answered by the agent (section 2).
      fills.set(
        field.selector,
        fill(field, { needs_human: true, sensitive: true, note: "Legal question — answer yourself" }),
      );
      continue;
    }

    const prof = matchProfileField(field, profile);
    if (prof) {
      const value = shapeValue(field, prof.value);
      if (value !== null) {
        fills.set(field.selector, fill(field, { value, confidence: PROFILE_CONFIDENCE, source: "profile" }));
        continue;
      }
    }

    const hit = matchAnswerBank(field.label, bank);
    if (hit) {
      const entry = hit.entry;
      if (!entry.answer.trim()) {
        fills.set(
          field.selector,
          fill(field, {
            needs_human: true,
            sensitive: entry.sensitive,
            answer_id: entry.id,
            note: "Answer bank entry is empty",
          }),
        );
        continue;
      }
      if (cat === "salary" && !salaryInRange(entry.answer, profileRow.salary_min, profileRow.salary_max)) {
        fills.set(
          field.selector,
          fill(field, {
            value: shapeValue(field, entry.answer),
            confidence: 0.5,
            source: "answer_bank",
            sensitive: true,
            answer_id: entry.id,
            note: "Salary outside saved range — check before sending",
          }),
        );
        continue;
      }
      const value = shapeValue(field, entry.answer);
      if (value !== null) {
        fills.set(
          field.selector,
          fill(field, {
            value,
            confidence: hit.confidence,
            source: "answer_bank",
            sensitive: entry.sensitive,
            answer_id: entry.id,
          }),
        );
        continue;
      }
    }

    if (field.type === "file") {
      fills.set(field.selector, fill(field, { needs_human: true, note: "Unknown file upload" }));
    } else if (field.type === "textarea" && cat === "free_text") {
      freeText.push(field);
    } else {
      pendingLlm.push(field);
    }
  }

  const ctx: WritingContext = {
    profile,
    tone: profileRow.tone_profile,
    samples: profileRow.writing_samples,
    banned: profileRow.banned_phrases,
    company: job.company,
    title: job.title,
    jobText: description,
  };
  const canUseLlm = llmConfigured();

  // LLM mapping for unmatched non-essay fields (Haiku-class).
  if (pendingLlm.length && canUseLlm) {
    try {
      const mapped = await mapFieldsWithLlm(pendingLlm, profile, bank);
      for (const field of pendingLlm) {
        const m = mapped.get(field.selector);
        if (!m) continue;
        fills.set(field.selector, m);
      }
    } catch (err) {
      console.warn("[fill-plan] LLM mapping failed", err instanceof Error ? err.message : err);
    }
  }
  for (const field of pendingLlm) {
    if (!fills.has(field.selector))
      fills.set(field.selector, fill(field, { needs_human: field.required, note: "No match" }));
  }

  // Cover letter and free-text answers in my tone (Sonnet-class).
  let coverLetter: string | null = null;
  let coverBanned: string[] = [];
  const generatedTexts: string[] = [];
  const needCover = coverFields.length > 0 || req.mode === "assist";
  const tasks: Promise<void>[] = [];
  if (needCover && canUseLlm) {
    tasks.push(
      generateCoverLetter(ctx)
        .then((out) => {
          coverLetter = out.text;
          coverBanned = out.banned_found;
          if (out.text) generatedTexts.push(out.text);
          for (const field of coverFields) {
            fills.set(
              field.selector,
              out.text && !out.needs_human
                ? fill(field, {
                    value: field.type === "file" ? "cover-letter.txt" : out.text,
                    confidence: 0.9,
                    source: "generated",
                  })
                : fill(field, { needs_human: true, note: "Could not write a truthful cover letter" }),
            );
          }
        })
        .catch((err) => {
          console.warn("[fill-plan] cover letter failed", err instanceof Error ? err.message : err);
        }),
    );
  }
  for (const field of freeText.slice(0, 8)) {
    if (!canUseLlm) break;
    tasks.push(
      answerFreeText(ctx, field.label, field.maxlength ?? 1500)
        .then((out) => {
          if (out.text) generatedTexts.push(out.text);
          fills.set(
            field.selector,
            out.text && !out.needs_human
              ? fill(field, {
                  value: shapeValue(field, out.text),
                  confidence: out.banned_found.length ? 0.6 : 0.88,
                  source: "generated",
                  note: out.banned_found.length ? `Contains: ${out.banned_found.join(", ")}` : null,
                })
              : fill(field, { needs_human: true, note: "Needs my own answer" }),
          );
        })
        .catch(() => {
          fills.set(field.selector, fill(field, { needs_human: true, note: "Draft failed" }));
        }),
    );
  }
  await Promise.all(tasks);
  for (const field of [...freeText, ...coverFields]) {
    if (!fills.has(field.selector))
      fills.set(field.selector, fill(field, { needs_human: field.required, note: "Not drafted" }));
  }

  // Highlight anything below 0.7 (F5.3).
  for (const f of fills.values()) {
    if (f.value !== null && f.confidence < HIGHLIGHT_CONFIDENCE) f.needs_human = true;
  }

  const ordered = req.fields.map((f) => fills.get(f.selector)!).filter(Boolean);
  const submitWanted =
    req.mode === "auto" ? settings.auto_submit : Boolean(settings.per_site_submit[req.ats_type]);
  const autoAllowedHere = AUTO_SUBMIT_ATS.includes(req.ats_type) && AUTO_SUBMIT_ATS.includes(job.ats_type);

  // Fact check only matters before an auto-submit.
  let unsupported: string[] = [];
  if (submitWanted && autoAllowedHere && generatedTexts.length && canUseLlm) {
    try {
      const bankFacts = bank
        .filter((b) => b.answer && !b.sensitive)
        .map((b) => `${b.canonical_question}: ${b.answer}`)
        .join("\n");
      unsupported = await factCheck(generatedTexts.join("\n\n---\n\n"), profile, bankFacts);
    } catch {
      unsupported = ["Fact check could not run"];
    }
  }

  const blockedSensitiveIds = new Set(bank.filter((b) => b.sensitive && !b.auto_ok).map((b) => b.id));
  const gates = runGates({
    fields: req.fields,
    fills: ordered,
    blockedSensitiveIds,
    unsupportedClaims: unsupported,
    bannedPhrasesFound: coverBanned,
    coverLetterWords: coverFields.length && coverLetter ? wordCount(coverLetter) : null,
    score: job.score,
    minScore: settings.min_score,
    scamFlag: job.scam_flag,
    atsType: req.ats_type,
  });
  // For one-click mode a job I opened myself may be unscored; that alone shouldn't block "submit for me".
  const assistReasons = gates.reasons.filter((r) => r !== "Job has not been scored");
  const gatePass = req.mode === "assist" ? assistReasons.length === 0 : gates.pass;

  return {
    job_id: job.id,
    fields: ordered,
    resume: resume
      ? {
          version_id: resume.id,
          url: signedFileUrl("resume", resume.id),
          filename: resume.filename,
          label: resume.label,
        }
      : null,
    cover_letter: coverLetter,
    gates: req.mode === "assist" ? { pass: gatePass, reasons: assistReasons } : gates,
    submit_allowed: Boolean(submitWanted && autoAllowedHere && gatePass && !settings.kill_switch),
  };
}

async function mapFieldsWithLlm(
  fields: FieldDescriptor[],
  profile: ProfileData,
  bank: BankEntry[],
): Promise<Map<string, FieldFill>> {
  const bankText = bank
    .filter((b) => b.answer.trim())
    .map((b) => JSON.stringify({ id: b.id, q: b.canonical_question, a: b.answer, sensitive: b.sensitive }))
    .join("\n");
  const fieldText = fields
    .map((f) =>
      JSON.stringify({
        selector: f.selector,
        label: f.label,
        type: f.type,
        required: f.required,
        options: f.options.slice(0, 60),
        maxlength: f.maxlength ?? null,
      }),
    )
    .join("\n");
  const out = await llm({
    name: "field_map",
    tier: "fast",
    system: FIELD_MAP_SYSTEM,
    prompt: `${profileBlock(profile)}\n<answer_bank>\n${bankText}\n</answer_bank>\n<page_field>\n${fieldText}\n</page_field>`,
    schema: LlmFieldMapSchema,
  });
  const byId = new Map(bank.map((b) => [b.id, b]));
  const result = new Map<string, FieldFill>();
  for (const m of out.fields) {
    const field = fields.find((f) => f.selector === m.selector);
    if (!field) continue;
    const raw = field.type === "checkbox_group" ? (m.values ?? []).join(", ") : (m.value ?? "");
    const value = raw ? shapeValue(field, raw) : null;
    const entry = m.answer_id ? byId.get(m.answer_id) : undefined;
    // The model can't be more confident than a value that fits the field.
    const confidence = value === null ? 0 : Math.max(0, Math.min(1, m.confidence));
    result.set(field.selector, {
      selector: field.selector,
      label: field.label,
      value,
      confidence,
      source: m.source === "llm" ? "llm" : m.source,
      needs_human: m.needs_human || value === null || confidence < HIGHLIGHT_CONFIDENCE,
      sensitive: Boolean(entry?.sensitive),
      answer_id: entry?.id ?? null,
      note: null,
    });
  }
  return result;
}
