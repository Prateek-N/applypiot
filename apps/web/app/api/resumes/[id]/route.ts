import { del } from "@vercel/blob";
import { eq, ne } from "drizzle-orm";
import { z } from "zod";
import { HttpError, json, parseBody, requireUser, route } from "@/lib/api";
import { db } from "@/lib/db/client";
import { resumeVersions } from "@/lib/db/schema";

type Ctx = { params: Promise<{ id: string }> };

const PatchSchema = z.object({
  label: z.string().min(1).max(100).optional(),
  tags: z.array(z.string().max(50)).max(30).optional(),
  is_default: z.boolean().optional(),
});

export const PATCH = route(async (req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, PatchSchema);
  const [row] = await db.update(resumeVersions).set(body).where(eq(resumeVersions.id, id)).returning();
  if (!row) throw new HttpError(404, "Not found");
  if (body.is_default)
    await db.update(resumeVersions).set({ is_default: false }).where(ne(resumeVersions.id, id));
  return json({ ok: true });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  const [row] = await db.delete(resumeVersions).where(eq(resumeVersions.id, id)).returning();
  if (!row) throw new HttpError(404, "Not found");
  await del(row.file_url).catch(() => {});
  return json({ ok: true });
});
