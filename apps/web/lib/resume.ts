import { type ProfileData, ProfileDataSchema } from "@applypilot/shared";
import { llm } from "@/lib/llm/llm";
import { profileBlock, RESUME_PARSE_SYSTEM, TONE_SYSTEM } from "@/lib/llm/prompts";
import { LlmProfileSchema, LlmToneSchema } from "@/lib/llm/schemas";

export const RESUME_TYPES: Record<string, "pdf" | "docx"> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
};

/** Extract plain text: unpdf for PDF, mammoth for DOCX (section 6.3). */
export async function extractResumeText(buf: Buffer, kind: "pdf" | "docx"): Promise<string> {
  if (kind === "pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(buf));
    const { text } = await extractText(pdf, { mergePages: true });
    return String(text).trim();
  }
  const mammoth = await import("mammoth");
  const { value } = await mammoth.extractRawText({ buffer: buf });
  return value.trim();
}

/** Claude → structured profile JSON for me to review (F1.1). */
export async function parseResumeToProfile(text: string): Promise<ProfileData> {
  const out = await llm({
    name: "resume_parse",
    tier: "smart",
    system: RESUME_PARSE_SYSTEM,
    prompt: `<resume>\n${text.slice(0, 60_000)}\n</resume>`,
    schema: LlmProfileSchema,
  });
  return ProfileDataSchema.parse(out);
}

/** Tone profile from 3–5 writing samples, plus a sample paragraph to approve (F2.1). */
export async function buildTone(samples: string[], profile: ProfileData) {
  const prompt = `${profileBlock(profile)}\n${samples
    .map((s, i) => `<sample_${i + 1}>\n${s.slice(0, 6000)}\n</sample_${i + 1}>`)
    .join("\n")}`;
  return llm({ name: "tone_build", tier: "smart", system: TONE_SYSTEM, prompt, schema: LlmToneSchema });
}
