import { z } from "zod";
import { json, requireUser, requireUserOrExtension, route } from "@/lib/api";
import { encodeAnswer, getAnswerBank } from "@/lib/data";
import { db } from "@/lib/db/client";
import { answerBank } from "@/lib/db/schema";
import { SEED_ANSWERS } from "@/lib/seed-answers";

export const GET = route(async (req: Request) => {
  await requireUserOrExtension(req);
  return json(await getAnswerBank());
});

const AnswerSchema = z.object({
  canonical_question: z.string().min(1).max(1000),
  aliases: z.array(z.string().max(1000)).max(50).default([]),
  answer: z.string().max(10_000).default(""),
  answer_type: z.enum(["text", "yes_no", "choice", "number"]).default("text"),
  sensitive: z.boolean().default(false),
  auto_ok: z.boolean().default(false),
});

/** Create an entry, or { seed: true } to load the ~40 common ATS questions (F1.2). */
export const POST = route(async (req: Request) => {
  await requireUser();
  const raw = (await req.json().catch(() => ({}))) as { seed?: boolean };
  if (raw.seed) {
    const res = await db
      .insert(answerBank)
      .values(
        SEED_ANSWERS.map((s) => ({
          canonical_question: s.q,
          aliases: s.aliases,
          answer_type: s.type,
          sensitive: Boolean(s.sensitive),
          source: "seed" as const,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: answerBank.id });
    return json({ seeded: res.length });
  }
  const body = AnswerSchema.parse(raw);
  const [row] = await db
    .insert(answerBank)
    .values({ ...body, answer: encodeAnswer(body.answer, body.sensitive), source: "me" })
    .onConflictDoNothing()
    .returning({ id: answerBank.id });
  return json({ id: row?.id ?? null }, { status: row ? 201 : 409 });
});
