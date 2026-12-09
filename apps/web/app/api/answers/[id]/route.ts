import { eq } from "drizzle-orm";
import { z } from "zod";
import { HttpError, json, parseBody, requireUser, route } from "@/lib/api";
import { decodeEntry, encodeAnswer } from "@/lib/data";
import { db } from "@/lib/db/client";
import { answerBank } from "@/lib/db/schema";

type Ctx = { params: Promise<{ id: string }> };

const PatchSchema = z.object({
  canonical_question: z.string().min(1).max(1000).optional(),
  aliases: z.array(z.string().max(1000)).max(50).optional(),
  answer: z.string().max(10_000).optional(),
  answer_type: z.enum(["text", "yes_no", "choice", "number"]).optional(),
  sensitive: z.boolean().optional(),
  auto_ok: z.boolean().optional(),
});

export const PATCH = route(async (req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, PatchSchema);
  const [current] = await db.select().from(answerBank).where(eq(answerBank.id, id)).limit(1);
  if (!current) throw new HttpError(404, "Not found");
  const decoded = decodeEntry(current);
  const sensitive = body.sensitive ?? current.sensitive;
  const answer = body.answer ?? decoded.answer;
  await db
    .update(answerBank)
    .set({ ...body, sensitive, answer: encodeAnswer(answer, sensitive) })
    .where(eq(answerBank.id, id));
  return json({ ok: true });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  await db.delete(answerBank).where(eq(answerBank.id, id));
  return json({ ok: true });
});
