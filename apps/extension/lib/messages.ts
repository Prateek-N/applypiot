import type { FillPlanResponse, SentAnswer } from "@applypilot/shared";

/** Content script / popup → background. */
export type BgMessage =
  | { type: "api"; path: string; method?: string; body?: unknown }
  | { type: "fetch_file"; url: string }
  | { type: "capture" }
  | {
      type: "assist_submitted";
      job_id: string;
      answers: SentAnswer[];
      cover_letter: string | null;
      resume_version_id: string | null;
      learn: Array<{ question: string; answer: string }>;
      /** Log even without a confirmation page (I clicked "Mark as applied"). */
      force?: boolean;
    }
  | { type: "runner_tick" }
  | { type: "inject"; tabId: number };

/** Background → content script. */
export type ContentMessage =
  | { type: "runner_fill"; job_id: string }
  | { type: "runner_submit" }
  | { type: "page_state" }
  | { type: "open_panel" }
  | { type: "save_job" };

export type RunnerFillResult =
  | {
      status: "ready";
      plan: FillPlanResponse;
      answers: SentAnswer[];
    }
  | { status: "blocked"; reason: string };

export interface PageState {
  text: string;
  blocker: string | null;
  confirmed: boolean;
  url: string;
}

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string; status?: number };
