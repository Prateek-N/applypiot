import type { ProfileData, ToneProfile } from "@applypilot/shared";
import { findBannedPhrases } from "@/lib/gates";
import { llm } from "@/lib/llm/llm";
import {
  COVER_LETTER_RULES,
  FACT_CHECK_SYSTEM,
  profileBlock,
  toneBlock,
  writingSystem,
} from "@/lib/llm/prompts";
import { LlmFactCheckSchema, type LlmWriting, LlmWritingSchema } from "@/lib/llm/schemas";
import { clipTokens } from "@/lib/text";

export interface WritingContext {
  profile: ProfileData;
  tone: ToneProfile | null;
  samples: string[];
  banned: string[];
  company: string;
  title: string;
  jobText: string;
}

export interface WritingResult extends LlmWriting {
  banned_found: string[];
}

function bannedList(ctx: WritingContext): string[] {
  return [...new Set([...ctx.banned, ...(ctx.tone?.avoid ?? [])])];
}

async function writeWithRewrite(ctx: WritingContext, name: string, task: string): Promise<WritingResult> {
  const system = writingSystem(ctx.tone);
  const base = `${profileBlock(ctx.profile)}
${toneBlock(ctx.tone, ctx.samples)}
<job>
Company: ${ctx.company}
Title: ${ctx.title}
<job_description>
${clipTokens(ctx.jobText, 4000)}
</job_description>
</job>

${task}`;
  let out = await llm({ name, tier: "smart", system, prompt: base, schema: LlmWritingSchema });
  let found = out.text ? findBannedPhrases(out.text, bannedList(ctx)) : [];
  // F2.3: one rewrite if any banned phrase slipped through.
  if (found.length && out.text) {
    out = await llm({
      name: `${name}:rewrite`,
      tier: "smart",
      system,
      prompt: `${base}\n\nYour previous draft used banned phrases (${found.join(", ")}). Rewrite it without them, keeping everything else:\n<draft>\n${out.text}\n</draft>`,
      schema: LlmWritingSchema,
    });
    found = out.text ? findBannedPhrases(out.text, bannedList(ctx)) : [];
  }
  return { ...out, banned_found: found };
}

export function generateCoverLetter(ctx: WritingContext): Promise<WritingResult> {
  return writeWithRewrite(ctx, "cover_letter", `Write my cover letter for this job.\n${COVER_LETTER_RULES}`);
}

export function answerFreeText(
  ctx: WritingContext,
  question: string,
  maxChars: number,
): Promise<WritingResult> {
  return writeWithRewrite(
    ctx,
    "free_text",
    `Answer this application question in my voice, at most ${maxChars} characters, plain text, no greeting or sign-off.
<page_field>${question}</page_field>`,
  );
}

/** Gate 3: every claim in drafted text must be supported by the profile (section 10). */
export async function factCheck(text: string, profile: ProfileData, bankFacts: string): Promise<string[]> {
  if (!text.trim()) return [];
  const out = await llm({
    name: "fact_check",
    tier: "fast",
    system: FACT_CHECK_SYSTEM,
    prompt: `${profileBlock(profile)}\n<answer_bank>\n${bankFacts}\n</answer_bank>\n<writing>\n${text}\n</writing>`,
    schema: LlmFactCheckSchema,
    maxTokens: 2000,
  });
  return out.unsupported_claims;
}
