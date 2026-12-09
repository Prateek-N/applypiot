import { eq } from "drizzle-orm";
import { z } from "zod";
import { HttpError, json, parseBody, requireUser, route } from "@/lib/api";
import { getProfile } from "@/lib/data";
import { db } from "@/lib/db/client";
import { profile } from "@/lib/db/schema";
import { llmConfigured } from "@/lib/llm/llm";
import { buildTone } from "@/lib/resume";

export const maxDuration = 120;

const BodySchema = z.object({
  samples: z.array(z.string().trim().min(50).max(20_000)).min(3).max(5),
});

/** Build a tone profile from 3–5 samples and return a sample paragraph to approve (F2.1). */
export const POST = route(async (req: Request) => {
  await requireUser();
  const { samples } = await parseBody(req, BodySchema);
  if (!llmConfigured()) throw new HttpError(503, "No LLM API key configured");
  const p = await getProfile();
  const out = await buildTone(samples, p.data);
  const banned = [...new Set([...p.banned_phrases, ...out.tone.avoid])];
  await db
    .update(profile)
    .set({
      writing_samples: samples,
      tone_profile: out.tone,
      tone_sample: out.sample_paragraph,
      tone_approved: false,
      banned_phrases: banned,
    })
    .where(eq(profile.id, p.id));
  return json({ tone: out.tone, sample: out.sample_paragraph });
});
