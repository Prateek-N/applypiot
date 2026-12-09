/** Job status pipeline (F7.5). */
export const JOB_STATUSES = [
  "found",
  "queued",
  "applying",
  "applied",
  "viewed",
  "interview",
  "offer",
  "rejected",
  "skipped",
  "failed",
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const QUEUES = ["none", "auto", "review"] as const;
export type Queue = (typeof QUEUES)[number];

export const ATS_TYPES = [
  "greenhouse",
  "lever",
  "ashby",
  "workday",
  "icims",
  "smartrecruiters",
  "linkedin",
  "indeed",
  "glassdoor",
  "ziprecruiter",
  "email",
  "other",
] as const;
export type AtsType = (typeof ATS_TYPES)[number];

/** The only targets where unattended (overnight) submission is allowed (section 2). */
export const AUTO_SUBMIT_ATS: readonly AtsType[] = ["greenhouse", "lever", "ashby"];

/** Targets where the extension must never press submit by itself (section 2, acceptance test 9). */
export const NEVER_AUTO_SUBMIT_ATS: readonly AtsType[] = [
  "linkedin",
  "indeed",
  "glassdoor",
  "ziprecruiter",
  "workday",
  "icims",
  "smartrecruiters",
  "email",
  "other",
];

export const EVENT_TYPES = [
  "scouted",
  "scored",
  "queued",
  "fill_started",
  "submitted",
  "failed",
  "email_received",
  "status_changed",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

/** Field mapping confidence below which a field is highlighted and auto-submit is blocked (F5.3). */
export const HIGHLIGHT_CONFIDENCE = 0.7;
/** Every required field must reach this confidence before any auto-submit (section 10, gate 1). */
export const AUTO_SUBMIT_CONFIDENCE = 0.85;

export const DEFAULT_DAILY_CAP = 15;
export const HARD_DAILY_CAP = 40;
export const PER_COMPANY_LIMIT = 2;
export const PER_COMPANY_WINDOW_DAYS = 30;
export const DEFAULT_MIN_SCORE = 75;
export const LEASE_MINUTES = 10;
export const MIN_GAP_MINUTES = 2;
export const MAX_GAP_MINUTES = 6;
export const MAX_POSTING_AGE_DAYS = 14;
export const DEFAULT_SHORT_ANSWER_CHARS = 500;
