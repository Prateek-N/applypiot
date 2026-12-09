import { ProfileDataSchema } from "@applypilot/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { json, parseBody, requireUser, requireUserOrExtension, route } from "@/lib/api";
import { getProfile } from "@/lib/data";
import { db } from "@/lib/db/client";
import { profile } from "@/lib/db/schema";

export const GET = route(async (req: Request) => {
  await requireUserOrExtension(req);
  const p = await getProfile();
  return json({
    data: p.data,
    tone_profile: p.tone_profile,
    tone_sample: p.tone_sample,
    tone_approved: p.tone_approved,
    writing_samples: p.writing_samples,
    banned_phrases: p.banned_phrases,
    salary_min: p.salary_min,
    salary_max: p.salary_max,
    salary_currency: p.salary_currency,
  });
});

const PutSchema = z.object({
  data: ProfileDataSchema.optional(),
  banned_phrases: z.array(z.string().max(100)).max(200).optional(),
  salary_min: z.number().int().nonnegative().nullable().optional(),
  salary_max: z.number().int().nonnegative().nullable().optional(),
  salary_currency: z.string().length(3).optional(),
  tone_approved: z.boolean().optional(),
});

export const PUT = route(async (req: Request) => {
  await requireUser();
  const body = await parseBody(req, PutSchema);
  const p = await getProfile();
  await db.update(profile).set(body).where(eq(profile.id, p.id));
  return json({ ok: true });
});
