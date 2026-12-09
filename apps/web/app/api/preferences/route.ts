import { eq } from "drizzle-orm";
import { z } from "zod";
import { json, parseBody, requireUser, requireUserOrExtension, route } from "@/lib/api";
import { getPreferences } from "@/lib/data";
import { db } from "@/lib/db/client";
import { preferences } from "@/lib/db/schema";

export const GET = route(async (req: Request) => {
  await requireUserOrExtension(req);
  return json(await getPreferences());
});

const list = z.array(z.string().trim().max(200)).max(500);

const PutSchema = z.object({
  titles: list.optional(),
  seniority: list.optional(),
  locations: list.optional(),
  remote_ok: z.boolean().optional(),
  min_salary: z.number().int().nonnegative().nullable().optional(),
  include_companies: list.optional(),
  exclude_companies: list.optional(),
  exclude_keywords: list.optional(),
  watchlist: z
    .array(
      z.object({
        company: z.string().min(1),
        ats: z.enum(["greenhouse", "lever", "ashby"]),
        slug: z.string().min(1),
      }),
    )
    .max(500)
    .optional(),
  jsearch_queries: list.optional(),
  jsearch_country: z.string().min(2).max(3).optional(),
});

export const PUT = route(async (req: Request) => {
  await requireUser();
  const body = await parseBody(req, PutSchema);
  const p = await getPreferences();
  await db.update(preferences).set(body).where(eq(preferences.id, p.id));
  return json({ ok: true });
});
