import { eq } from "drizzle-orm";
import { json, requireUser, route } from "@/lib/api";
import { db } from "@/lib/db/client";
import { extensionTokens } from "@/lib/db/schema";

type Ctx = { params: Promise<{ id: string }> };

/** Revoke an extension token (section 11). */
export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  await db.update(extensionTokens).set({ revoked: true }).where(eq(extensionTokens.id, id));
  return json({ ok: true });
});
