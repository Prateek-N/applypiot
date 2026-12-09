import { z } from "zod";

/*
 * Schemas the models must return. Kept free of defaults/refinements so they translate cleanly
 * into structured-output JSON Schema; app-side schemas add defaults afterwards.
 */

export const LlmProfileSchema = z.object({
  contact: z.object({
    first_name: z.string(),
    last_name: z.string(),
    email: z.string(),
    phone: z.string(),
    location: z.string(),
    city: z.string(),
    country: z.string(),
  }),
  links: z.object({
    linkedin: z.string(),
    github: z.string(),
    portfolio: z.string(),
    other: z.array(z.string()),
  }),
  headline: z.string(),
  summary: z.string(),
  experience: z.array(
    z.object({
      company: z.string(),
      title: z.string(),
      location: z.string().nullable(),
      start: z.string().nullable(),
      end: z.string().nullable(),
      current: z.boolean(),
      highlights: z.array(z.string()),
    }),
  ),
  education: z.array(
    z.object({
      school: z.string(),
      degree: z.string().nullable(),
      field: z.string().nullable(),
      start: z.string().nullable(),
      end: z.string().nullable(),
    }),
  ),
  skills: z.array(z.object({ name: z.string(), years: z.number().nullable() })),
  certifications: z.array(z.string()),
});

export const LlmToneSchema = z.object({
  tone: z.object({
    formality: z.string(),
    avg_sentence_words: z.number(),
    openers: z.array(z.string()),
    signoff: z.string(),
    signature_phrases: z.array(z.string()),
    avoid: z.array(z.string()),
    style_notes: z.string(),
  }),
  sample_paragraph: z.string(),
});

export const LlmScoreSchema = z.object({
  score: z.number(),
  reasons: z.array(z.string()),
  missing: z.array(z.string()),
  seniority_fit: z.enum(["under", "match", "over", "unknown"]),
});
export type LlmScore = z.infer<typeof LlmScoreSchema>;

export const LlmFieldMapSchema = z.object({
  fields: z.array(
    z.object({
      selector: z.string(),
      value: z.string().nullable(),
      values: z.array(z.string()).nullable(),
      confidence: z.number(),
      source: z.enum(["profile", "answer_bank", "llm"]),
      needs_human: z.boolean(),
      answer_id: z.string().nullable(),
    }),
  ),
});
export type LlmFieldMap = z.infer<typeof LlmFieldMapSchema>;

export const LlmWritingSchema = z.object({
  text: z.string().nullable(),
  facts_used: z.array(z.string()),
  needs_human: z.boolean(),
});
export type LlmWriting = z.infer<typeof LlmWritingSchema>;

export const LlmFactCheckSchema = z.object({
  unsupported_claims: z.array(z.string()),
});

export const LlmEmailClassSchema = z.object({
  class: z.enum(["received", "rejection", "interview", "assessment", "offer", "other"]),
  company: z.string().nullable(),
  confidence: z.number(),
  suspicious: z.boolean(),
  suspicious_reason: z.string().nullable(),
});
export type LlmEmailClass = z.infer<typeof LlmEmailClassSchema>;
