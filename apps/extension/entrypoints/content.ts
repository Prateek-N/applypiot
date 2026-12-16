import { browser } from "wxt/browser";
import { defineContentScript } from "wxt/utils/define-content-script";
import { pickAdapter } from "@/lib/adapters/generic";
import type { Adapter } from "@/lib/adapters/types";
import { pageState, visibleBlocker } from "@/lib/blockers";
import { contentBridge, sendBg } from "@/lib/bridge";
import { type FillSession, finalAnswers, learnedAnswers, missingRequired, runFill } from "@/lib/engine";
import { extractFields } from "@/lib/extract";
import { ATS_HOST_PATTERNS } from "@/lib/hosts";
import type { ContentMessage, Reply, RunnerFillResult } from "@/lib/messages";
import { PageUi } from "@/lib/ui";

declare global {
  interface Window {
    __applypilot?: boolean;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default defineContentScript({
  matches: ATS_HOST_PATTERNS,
  runAt: "document_idle",
  // Run inside iframes too: Greenhouse/Workday forms are often embedded as an
  // iframe on a company careers page, so the form lives in a sub-frame.
  allFrames: true,
  main() {
    // Also injected on demand from the popup for other sites; run once per page.
    if (window.__applypilot) return;
    window.__applypilot = true;
    new ContentController().start();
  },
});

class ContentController {
  private adapter: Adapter = pickAdapter(document);
  private ui: PageUi | null = null;
  private session: FillSession | null = null;
  private logged = false;
  private handled = new Set<string>();

  start() {
    browser.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
      this.onMessage(msg as ContentMessage)
        .then((data) => sendResponse({ ok: true, data } satisfies Reply<unknown>))
        .catch((err: unknown) =>
          sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
        );
      return true;
    });
    this.watchForForm();
    this.hookSubmit();
  }

  /* ---------------------------- detection ---------------------------- */

  private hasForm(): boolean {
    const root = this.adapter.formRoot(document);
    if (!root) return false;
    const fields = extractFields(root, { hint: this.adapter.hint });
    return fields.length >= 3 || fields.some((f) => f.type === "file");
  }

  private watchForForm() {
    let timer: number | undefined;
    const check = () => {
      if (this.hasForm()) {
        this.ui ??= new PageUi(document, () => void this.assist());
      }
      // Multi-page forms (F5.6): offer to fill again when new fields appear after "Next".
      if (this.session && this.ui) {
        const root = this.adapter.formRoot(document);
        const fresh = root ? extractFields(root, { hint: this.adapter.hint, skip: this.handled }) : [];
        if (fresh.length) this.ui.idle("Fill this page");
      }
    };
    check();
    new MutationObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(check, 600);
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  /* ---------------------------- one-click ---------------------------- */

  private async assist() {
    const ui = this.ui!;
    ui.busy("Filling…");
    try {
      const blocker = visibleBlocker(document);
      const session = await runFill(document, this.adapter, contentBridge, {
        mode: "assist",
        jobId: this.session?.plan.job_id,
        skip: this.handled,
      });
      this.mergeSession(session);
      const total = session.fields.length;
      const needs = session.fields.filter((f) => {
        const p = session.fills.get(f.selector);
        return session.failed.has(f.selector) || !p || p.needs_human || (p.value === null && f.required);
      });
      const missing = missingRequired(document, session);
      const lines: Array<{ text: string; tone?: "ok" | "warn" | "err" }> = [
        { text: `Filled ${total - needs.length} of ${total} fields.`, tone: "ok" },
      ];
      if (session.plan.resume) {
        lines.push({
          text: session.resumeAttached
            ? `Resume attached: ${session.plan.resume.label}`
            : "Resume not attached — add it by hand",
          tone: session.resumeAttached ? "ok" : "warn",
        });
      }
      if (needs.length) lines.push({ text: `${needs.length} highlighted in yellow need you.`, tone: "warn" });
      for (const m of missing.slice(0, 6)) lines.push({ text: `Required: ${m}`, tone: "warn" });
      if (blocker)
        lines.push({
          text: `This page shows a ${blocker.replace("_", " ")}. Handle it yourself.`,
          tone: "err",
        });

      const canSubmitForMe =
        session.plan.submit_allowed &&
        this.adapter.canAutoSubmit &&
        missing.length === 0 &&
        !blocker &&
        needs.length === 0;
      const actions = [];
      if (canSubmitForMe) {
        lines.push({ text: "All checks passed — submitting for you.", tone: "ok" });
      } else {
        lines.push({ text: "Review everything, then press the page's Submit button." });
        for (const r of session.plan.gates.reasons.slice(0, 4)) lines.push({ text: r, tone: "warn" });
      }
      if (session.plan.cover_letter) {
        actions.push({
          label: "Copy cover letter",
          onClick: () => void navigator.clipboard.writeText(session.plan.cover_letter ?? ""),
        });
      }
      actions.push({ label: "Mark as applied", onClick: () => void this.logSubmission(true) });
      ui.show("ApplyPilot", lines, actions);
      ui.idle("Fill again");
      if (canSubmitForMe) {
        await sleep(800);
        this.adapter.submitButton(document)?.click();
      }
    } catch (err) {
      ui.show("ApplyPilot", [{ text: err instanceof Error ? err.message : String(err), tone: "err" }]);
      ui.idle();
    }
  }

  private mergeSession(next: FillSession) {
    for (const f of next.fields) this.handled.add(f.selector);
    if (!this.session) {
      this.session = next;
      return;
    }
    // Keep earlier pages' fields so the final log has every answer.
    this.session.fields.push(...next.fields);
    for (const [k, v] of next.fills) this.session.fills.set(k, v);
    for (const s of next.failed) this.session.failed.add(s);
    this.session.plan = { ...next.plan, fields: [...this.session.plan.fields, ...next.plan.fields] };
    this.session.resumeAttached ||= next.resumeAttached;
  }

  /** When I press Submit, record final values, screenshot and teach new answers (section 3.2 step 7). */
  private hookSubmit() {
    const handler = (ev: Event) => {
      if (!this.session || this.logged) return;
      const target = ev.target as HTMLElement | null;
      const submit = this.adapter.submitButton(document);
      const isSubmit =
        ev.type === "submit" || (submit && target && (submit === target || submit.contains(target)));
      if (isSubmit) void this.logSubmission(false);
    };
    document.addEventListener("click", handler, true);
    document.addEventListener("submit", handler, true);
  }

  private async logSubmission(force: boolean) {
    if (!this.session || this.logged) return;
    const s = this.session;
    const payload = {
      type: "assist_submitted" as const,
      job_id: s.plan.job_id,
      answers: finalAnswers(document, s),
      cover_letter: s.plan.cover_letter,
      resume_version_id: s.resumeAttached ? (s.plan.resume?.version_id ?? null) : null,
      learn: learnedAnswers(document, s),
      force,
    };
    try {
      const res = await sendBg<{ logged: boolean }>(payload);
      if (res.logged) {
        this.logged = true;
        this.ui?.show("ApplyPilot", [{ text: "Logged as Applied in your dashboard.", tone: "ok" }]);
      } else if (!force) {
        this.ui?.show(
          "ApplyPilot",
          [
            {
              text: "I didn't see a confirmation page yet. If it went through, mark it as applied.",
              tone: "warn",
            },
          ],
          [{ label: "Mark as applied", onClick: () => void this.logSubmission(true) }],
        );
      }
    } catch (err) {
      this.ui?.show("ApplyPilot", [
        { text: `Could not log: ${err instanceof Error ? err.message : err}`, tone: "err" },
      ]);
    }
  }

  /* ---------------------------- messages ---------------------------- */

  private async onMessage(msg: ContentMessage): Promise<unknown> {
    switch (msg.type) {
      case "page_state":
        return pageState(document);
      case "open_panel":
        this.ui ??= new PageUi(document, () => void this.assist());
        await this.assist();
        return true;
      case "save_job": {
        const info = this.adapter.jobInfo(document);
        return sendBg({
          type: "api",
          path: "/api/jobs/save",
          body: {
            url: location.href,
            title: info.title || document.title || "Untitled role",
            company: info.company || location.hostname,
            description: info.description,
          },
        });
      }
      case "runner_fill":
        return this.runnerFill(msg.job_id);
      case "runner_submit": {
        if (!this.adapter.canAutoSubmit)
          throw new Error(`Auto-submit is never allowed on ${this.adapter.id}`);
        const btn = this.adapter.submitButton(document);
        if (!btn) throw new Error("Submit button not found");
        btn.scrollIntoView({ block: "center" });
        btn.click();
        return true;
      }
    }
  }

  /** Overnight runner: fill, check every required field and the gates; never get around a blocker (F6.2). */
  private async runnerFill(jobId: string): Promise<RunnerFillResult> {
    for (let i = 0; i < 15 && !this.hasForm(); i++) await sleep(1000);
    if (!this.hasForm()) return { status: "blocked", reason: "Application form not found (unknown page)" };
    const before = visibleBlocker(document);
    if (before) return { status: "blocked", reason: `Blocked by ${before}` };
    if (!this.adapter.canAutoSubmit)
      return { status: "blocked", reason: `${this.adapter.id} is assisted-apply only` };

    const session = await runFill(document, this.adapter, contentBridge, { mode: "auto", jobId });
    this.session = session;
    await sleep(500);
    const after = visibleBlocker(document);
    if (after) return { status: "blocked", reason: `Blocked by ${after}` };
    const missing = missingRequired(document, session);
    if (missing.length)
      return { status: "blocked", reason: `Required fields empty: ${missing.slice(0, 5).join("; ")}` };
    if (session.failed.size) {
      const labels = session.fields.filter((f) => session.failed.has(f.selector)).map((f) => f.label);
      return { status: "blocked", reason: `Could not fill: ${labels.slice(0, 5).join("; ")}` };
    }
    if (!session.plan.submit_allowed) {
      return { status: "blocked", reason: session.plan.gates.reasons.join("; ") || "Quality gates failed" };
    }
    this.logged = true; // the runner logs this submission itself
    return { status: "ready", plan: session.plan, answers: finalAnswers(document, session) };
  }
}
