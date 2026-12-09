import { z } from "zod";
import { ATS_TYPES, JOB_STATUSES, QUEUES } from "./constants";

export const AtsTypeSchema = z.enum(ATS_TYPES);
export const JobStatusSchema = z.enum(JOB_STATUSES);
export const QueueSchema = z.enum(QUEUES);

/* ------------------------------------------------------------------ */
/* Profile (F1.1)                                                      */
/* ------------------------------------------------------------------ */

export const ExperienceSchema = z.object({
  company: z.string(),
  title: z.string(),
  location: z.string().nullable().optional(),
  start: z.string().nullable().optional(),
  end: z.string().nullable().optional(),
  current: z.boolean().optional(),
  highlights: z.array(z.string()).default([]),
});

export const EducationSchema = z.object({
  school: z.string(),
  degree: z.string().nullable().optional(),
  field: z.string().nullable().optional(),
  start: z.string().nullable().optional(),
  end: z.string().nullable().optional(),
});

export const ProfileDataSchema = z.object({
  contact: z.object({
    first_name: z.string().default(""),
    last_name: z.string().default(""),
    email: z.string().default(""),
    phone: z.string().default(""),
    location: z.string().default(""),
    city: z.string().default(""),
    country: z.string().default(""),
  }),
  links: z.object({
    linkedin: z.string().default(""),
    github: z.string().default(""),
    portfolio: z.string().default(""),
    other: z.array(z.string()).default([]),
  }),
  headline: z.string().default(""),
  summary: z.string().default(""),
  experience: z.array(ExperienceSchema).default([]),
  education: z.array(EducationSchema).default([]),
  skills: z.array(z.object({ name: z.string(), years: z.number().nullable().optional() })).default([]),
  certifications: z.array(z.string()).default([]),
});
export type ProfileData = z.infer<typeof ProfileDataSchema>;

export const EMPTY_PROFILE: ProfileData = ProfileDataSchema.parse({ contact: {}, links: {} });

export const ToneProfileSchema = z.object({
  formality: z.string(),
  avg_sentence_words: z.number(),
  openers: z.array(z.string()),
  signoff: z.string(),
  signature_phrases: z.array(z.string()),
  avoid: z.array(z.string()),
  style_notes: z.string(),
});
export type ToneProfile = z.infer<typeof ToneProfileSchema>;

/* ------------------------------------------------------------------ */
/* Form fields (F5.1)                                                  */
/* ------------------------------------------------------------------ */

export const FIELD_TYPES = [
  "text",
  "email",
  "tel",
  "url",
  "number",
  "date",
  "textarea",
  "select",
  "radio",
  "checkbox",
  "checkbox_group",
  "file",
  "combobox",
] as const;
export const FieldTypeSchema = z.enum(FIELD_TYPES);
export type FieldType = z.infer<typeof FieldTypeSchema>;

export const FieldDescriptorSchema = z.object({
  /** Stable selector the extension can use to find the field again. */
  selector: z.string(),
  label: z.string(),
  type: FieldTypeSchema,
  required: z.boolean().default(false),
  options: z.array(z.string()).default([]),
  name: z.string().nullable().optional(),
  autocomplete: z.string().nullable().optional(),
  placeholder: z.string().nullable().optional(),
  maxlength: z.number().nullable().optional(),
  /** Adapter-provided semantic hint, e.g. "first_name", "resume", "cover_letter". */
  hint: z.string().nullable().optional(),
});
export type FieldDescriptor = z.infer<typeof FieldDescriptorSchema>;

export const FieldSourceSchema = z.enum(["profile", "answer_bank", "llm", "generated", "resume", "none"]);
export type FieldSource = z.infer<typeof FieldSourceSchema>;

export const FieldFillSchema = z.object({
  selector: z.string(),
  label: z.string(),
  /** string for text/select/radio, string[] for checkbox groups, boolean for single checkbox, null when unknown. */
  value: z.union([z.string(), z.array(z.string()), z.boolean(), z.null()]),
  confidence: z.number().min(0).max(1),
  source: FieldSourceSchema,
  needs_human: z.boolean().default(false),
  sensitive: z.boolean().default(false),
  /** answer_bank id when the value came from the bank */
  answer_id: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
});
export type FieldFill = z.infer<typeof FieldFillSchema>;

/* ------------------------------------------------------------------ */
/* API contracts used by the extension (section 9)                     */
/* ------------------------------------------------------------------ */

export const FillPlanRequestSchema = z.object({
  page_url: z.string(),
  ats_type: AtsTypeSchema,
  fields: z.array(FieldDescriptorSchema).max(400),
  job_text: z.string().max(60_000).default(""),
  job_title: z.string().nullable().optional(),
  company: z.string().nullable().optional(),
  job_id: z.string().uuid().nullable().optional(),
  /** "assist" = one-click apply with me reviewing; "auto" = overnight runner. */
  mode: z.enum(["assist", "auto"]).default("assist"),
});
export type FillPlanRequest = z.infer<typeof FillPlanRequestSchema>;

export const GateResultSchema = z.object({
  pass: z.boolean(),
  reasons: z.array(z.string()),
});
export type GateResult = z.infer<typeof GateResultSchema>;

export const FillPlanResponseSchema = z.object({
  job_id: z.string().uuid(),
  fields: z.array(FieldFillSchema),
  resume: z
    .object({ version_id: z.string(), url: z.string(), filename: z.string(), label: z.string() })
    .nullable(),
  cover_letter: z.string().nullable(),
  gates: GateResultSchema,
  submit_allowed: z.boolean(),
});
export type FillPlanResponse = z.infer<typeof FillPlanResponseSchema>;

export const LearnRequestSchema = z.object({
  question: z.string().min(1).max(1000),
  answer: z.string().max(10_000),
  answer_type: z.enum(["text", "yes_no", "choice", "number"]).default("text"),
  options: z.array(z.string()).optional(),
});

export const SentAnswerSchema = z.object({
  label: z.string(),
  value: z.union([z.string(), z.array(z.string()), z.boolean(), z.null()]),
  source: FieldSourceSchema,
  confidence: z.number(),
});
export type SentAnswer = z.infer<typeof SentAnswerSchema>;

export const ApplicationLogSchema = z.object({
  job_id: z.string().uuid(),
  answers: z.array(SentAnswerSchema),
  cover_letter: z.string().nullable().optional(),
  resume_version_id: z.string().uuid().nullable().optional(),
  submitted_by: z.enum(["me", "auto"]),
  /** PNG data URL from chrome.tabs.captureVisibleTab */
  screenshot: z.string().nullable().optional(),
  confirmation_text: z.string().max(20_000).nullable().optional(),
  page_url: z.string().nullable().optional(),
});
export type ApplicationLog = z.infer<typeof ApplicationLogSchema>;

export const SaveJobSchema = z.object({
  url: z.string().url(),
  title: z.string().min(1).max(300),
  company: z.string().min(1).max(200),
  location: z.string().max(200).nullable().optional(),
  description: z.string().max(60_000).nullable().optional(),
});

export const RunnerReportSchema = z.object({
  job_id: z.string().uuid(),
  result: z.enum(["submitted", "needs_review", "failed"]),
  reason: z.string().max(2000).nullable().optional(),
});
export type RunnerReport = z.infer<typeof RunnerReportSchema>;

export const RunnerClaimSchema = z.object({
  job: z
    .object({
      id: z.string().uuid(),
      apply_url: z.string(),
      company: z.string(),
      title: z.string(),
      ats_type: AtsTypeSchema,
    })
    .nullable(),
  /** Why nothing was claimed, for the popup. */
  reason: z.string().nullable(),
  /** ISO time when the next claim may succeed (random 2-6 minute gaps). */
  next_run_after: z.string().nullable(),
  kill_switch: z.boolean(),
});
export type RunnerClaim = z.infer<typeof RunnerClaimSchema>;

export const PairRequestSchema = z.object({ code: z.string().min(6).max(12) });
export const PairResponseSchema = z.object({ token: z.string() });
