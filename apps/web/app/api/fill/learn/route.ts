import { categorize, LearnRequestSchema, matchAnswerBank } from "@applypilot/shared";
import { eq } from "drizzle-orm";
import { json, parseBody, requireUserOrExtension, route } from "@/lib/api";
import { encodeAnswer, getAnswerBank } from "@/lib/data";
import { db } from "@/lib/db/client";
import { answerBank } from "@/lib/db/schema";

/**
 * Save my answer to a new question into the answer bank so it's never asked again (F1.4).
 * If a close match exists, the question becomes an alias and the answer is updated.
 */
export const POST = route(async (req: Request) => {
  await requireUserOrExtension(req);
  const body = await parseBody(req, LearnRequestSchema);
  const cat = categorize(body.question);
  // Legal answers are never stored for reuse: they must be answered by hand each time.
  if (cat === "legal") return json({ saved: false, reason: "legal questions are never auto-answered" });
  const sensitive = cat === "eeo" || cat === "salary";
  const bank = await getAnswerBank();
  const hit = matchAnswerBank(body.question, bank);
  if (hit) {
    const aliases = hit.exact ? hit.entry.aliases : [...new Set([...hit.entry.aliases, body.question])];
    const isSensitive = hit.entry.sensitive || sensitive;
    await db
      .update(answerBank)
      .set({ aliases, answer: encodeAnswer(body.answer, isSensitive), sensitive: isSensitive })
      .where(eq(answerBank.id, hit.entry.id));
    return json({ saved: true, id: hit.entry.id, merged: true });
  }
  const [row] = await db
    .insert(answerBank)
    .values({
      canonical_question: body.question,
      aliases: [],
      answer: encodeAnswer(body.answer, sensitive),
      answer_type: body.answer_type,
      sensitive,
      source: "learned",
    })
    .onConflictDoNothing()
    .returning({ id: answerBank.id });
  return json({ saved: Boolean(row), id: row?.id ?? null, merged: false });
});
