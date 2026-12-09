import type {
  AtsType,
  EventType,
  FieldSource,
  JobStatus,
  ProfileData,
  Queue,
  SentAnswer,
  ToneProfile,
} from "@applypilot/shared";
import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const base = {
  id: uuid("id").primaryKey().defaultRandom(),
  created_at: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updated_at: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/** Singleton row: the one user's profile and tone. */
export const profile = pgTable("profile", {
  ...base,
  data: jsonb("data").$type<ProfileData>().notNull(),
  tone_profile: jsonb("tone_profile").$type<ToneProfile | null>(),
  tone_sample: text("tone_sample"),
  tone_approved: boolean("tone_approved").notNull().default(false),
  writing_samples: text("writing_samples").array().notNull().default(sql`'{}'::text[]`),
  banned_phrases: text("banned_phrases").array().notNull().default(sql`'{}'::text[]`),
  salary_min: integer("salary_min"),
  salary_max: integer("salary_max"),
  salary_currency: text("salary_currency").notNull().default("USD"),
});

export const resumeVersions = pgTable("resume_versions", {
  ...base,
  label: text("label").notNull(),
  tags: text("tags").array().notNull().default(sql`'{}'::text[]`),
  file_url: text("file_url").notNull(),
  filename: text("filename").notNull(),
  content_type: text("content_type").notNull(),
  parsed_text: text("parsed_text"),
  is_default: boolean("is_default").notNull().default(false),
});

export const answerBank = pgTable(
  "answer_bank",
  {
    ...base,
    canonical_question: text("canonical_question").notNull(),
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    /** Encrypted (enc:v1:…) when `sensitive` is true. */
    answer: text("answer").notNull().default(""),
    answer_type: text("answer_type")
      .$type<"text" | "yes_no" | "choice" | "number">()
      .notNull()
      .default("text"),
    sensitive: boolean("sensitive").notNull().default(false),
    auto_ok: boolean("auto_ok").notNull().default(false),
    source: text("source").$type<"seed" | "me" | "learned">().notNull().default("me"),
  },
  (t) => [uniqueIndex("answer_bank_question_idx").on(t.canonical_question)],
);

export interface WatchlistEntry {
  company: string;
  ats: "greenhouse" | "lever" | "ashby";
  slug: string;
}

export const preferences = pgTable("preferences", {
  ...base,
  titles: text("titles").array().notNull().default(sql`'{}'::text[]`),
  seniority: text("seniority").array().notNull().default(sql`'{}'::text[]`),
  locations: text("locations").array().notNull().default(sql`'{}'::text[]`),
  remote_ok: boolean("remote_ok").notNull().default(true),
  min_salary: integer("min_salary"),
  include_companies: text("include_companies").array().notNull().default(sql`'{}'::text[]`),
  exclude_companies: text("exclude_companies").array().notNull().default(sql`'{}'::text[]`),
  exclude_keywords: text("exclude_keywords").array().notNull().default(sql`'{}'::text[]`),
  watchlist: jsonb("watchlist").$type<WatchlistEntry[]>().notNull().default([]),
  jsearch_queries: text("jsearch_queries").array().notNull().default(sql`'{}'::text[]`),
  jsearch_country: text("jsearch_country").notNull().default("us"),
});

export const automationSettings = pgTable("automation_settings", {
  ...base,
  auto_submit: boolean("auto_submit").notNull().default(false),
  daily_cap: integer("daily_cap").notNull().default(15),
  min_score: integer("min_score").notNull().default(75),
  window_start: text("window_start").notNull().default("01:00"),
  window_end: text("window_end").notNull().default("05:00"),
  timezone: text("timezone").notNull().default("America/New_York"),
  kill_switch: boolean("kill_switch").notNull().default(false),
  /** ATS → "submit for me" in one-click mode. Only greenhouse/lever/ashby are honoured. */
  per_site_submit: jsonb("per_site_submit").$type<Partial<Record<AtsType, boolean>>>().notNull().default({}),
  /** Random 2–6 minute gap enforcement between overnight submissions. */
  next_run_after: timestamp("next_run_after", { withTimezone: true }),
  /** "Window = now" test override (build plan Day 2 check). */
  window_override_until: timestamp("window_override_until", { withTimezone: true }),
});

export const jobs = pgTable(
  "jobs",
  {
    ...base,
    source: text("source").notNull(),
    external_id: text("external_id"),
    dedupe_key: text("dedupe_key").notNull(),
    url_key: text("url_key"),
    company: text("company").notNull(),
    title: text("title").notNull(),
    location: text("location"),
    remote: boolean("remote"),
    salary_min: integer("salary_min"),
    salary_max: integer("salary_max"),
    description: text("description"),
    apply_url: text("apply_url").notNull(),
    ats_type: text("ats_type").$type<AtsType>().notNull().default("other"),
    posted_at: timestamp("posted_at", { withTimezone: true }),
    score: integer("score"),
    score_reasons: jsonb("score_reasons").$type<{
      reasons: string[];
      missing: string[];
      seniority_fit?: string;
      filtered?: string;
    } | null>(),
    scam_flag: boolean("scam_flag").notNull().default(false),
    scam_reasons: text("scam_reasons").array().notNull().default(sql`'{}'::text[]`),
    status: text("status").$type<JobStatus>().notNull().default("found"),
    queue: text("queue").$type<Queue>().notNull().default("none"),
    review_reason: text("review_reason"),
    lease_until: timestamp("lease_until", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    scored_at: timestamp("scored_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("jobs_dedupe_key_idx").on(t.dedupe_key),
    index("jobs_url_key_idx").on(t.url_key),
    index("jobs_queue_status_idx").on(t.queue, t.status),
    index("jobs_created_idx").on(t.created_at),
  ],
);

export const applications = pgTable(
  "applications",
  {
    ...base,
    job_id: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    resume_version_id: uuid("resume_version_id").references(() => resumeVersions.id, {
      onDelete: "set null",
    }),
    cover_letter: text("cover_letter"),
    answers: jsonb("answers").$type<SentAnswer[]>().notNull().default([]),
    submitted_by: text("submitted_by").$type<"me" | "auto">().notNull(),
    submitted_at: timestamp("submitted_at", { withTimezone: true }),
    screenshot_url: text("screenshot_url"),
    confirmation_text: text("confirmation_text"),
    error: text("error"),
  },
  (t) => [index("applications_job_idx").on(t.job_id), index("applications_submitted_idx").on(t.submitted_at)],
);

export const events = pgTable(
  "events",
  {
    ...base,
    job_id: uuid("job_id").references(() => jobs.id, { onDelete: "cascade" }),
    type: text("type").$type<EventType>().notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index("events_job_idx").on(t.job_id), index("events_type_created_idx").on(t.type, t.created_at)],
);

export const emailMessages = pgTable(
  "email_messages",
  {
    ...base,
    gmail_id: text("gmail_id").notNull(),
    from: text("from").notNull(),
    subject: text("subject").notNull(),
    received_at: timestamp("received_at", { withTimezone: true }),
    classified_as: text("classified_as"),
    confidence: real("confidence"),
    suspicious: boolean("suspicious").notNull().default(false),
    job_id: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("email_gmail_id_idx").on(t.gmail_id)],
);

export const extensionTokens = pgTable("extension_tokens", {
  ...base,
  token_hash: text("token_hash").notNull().unique(),
  label: text("label"),
  last_seen: timestamp("last_seen", { withTimezone: true }),
  revoked: boolean("revoked").notNull().default(false),
});

/** One-time pairing codes (gap fill: section 3.1 step 7). */
export const pairingCodes = pgTable("pairing_codes", {
  ...base,
  code_hash: text("code_hash").notNull().unique(),
  expires_at: timestamp("expires_at", { withTimezone: true }).notNull(),
  used: boolean("used").notNull().default(false),
});

/** Google OAuth tokens for Gmail (gap fill: section 2 credentials policy). Refresh token is encrypted. */
export const integrations = pgTable("integrations", {
  ...base,
  provider: text("provider").notNull().unique(),
  account_email: text("account_email"),
  refresh_token_enc: text("refresh_token_enc").notNull(),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
  last_sync_at: timestamp("last_sync_at", { withTimezone: true }),
});

/** Cursor state for self-chaining cron batches. */
export const cronState = pgTable("cron_state", {
  ...base,
  name: text("name").notNull().unique(),
  cursor: integer("cursor").notNull().default(0),
  run_id: text("run_id"),
  last_run_at: timestamp("last_run_at", { withTimezone: true }),
  last_result: jsonb("last_result").$type<Record<string, unknown>>(),
});

export type Job = typeof jobs.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type AnswerBankEntry = typeof answerBank.$inferSelect;
export type Preferences = typeof preferences.$inferSelect;
export type AutomationSettings = typeof automationSettings.$inferSelect;
export type ProfileRow = typeof profile.$inferSelect;
export type ResumeVersion = typeof resumeVersions.$inferSelect;
export type EventRow = typeof events.$inferSelect;
export type { FieldSource };
