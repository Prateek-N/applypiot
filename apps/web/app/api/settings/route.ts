import { ATS_TYPES, HARD_DAILY_CAP } from "@applypilot/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { type Caller, HttpError, json, parseBody, requireUserOrExtension, route } from "@/lib/api";
import { getSettings } from "@/lib/data";
import { db } from "@/lib/db/client";
import { automationSettings } from "@/lib/db/schema";
import { autoSubmittedToday, windowOpen } from "@/lib/runner";

export const GET = route(async (req: Request) => {
  await requireUserOrExtension(req);
  const s = await getSettings();
  return json({ ...s, window_open: windowOpen(s), submitted_today: await autoSubmittedToday(s) });
});

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const PutSchema = z.object({
  auto_submit: z.boolean().optional(),
  daily_cap: z.number().int().min(0).max(HARD_DAILY_CAP).optional(),
  min_score: z.number().int().min(0).max(100).optional(),
  window_start: hhmm.optional(),
  window_end: hhmm.optional(),
  timezone: z
    .string()
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "Unknown time zone")
    .optional(),
  kill_switch: z.boolean().optional(),
  per_site_submit: z.partialRecord(z.enum(ATS_TYPES), z.boolean()).optional(),
  /** Minutes to force the window open (testing: "window set to now"). 0 clears it. */
  window_override_minutes: z.number().int().min(0).max(240).optional(),
});

/** The extension may only flip the kill switch (popup); everything else needs the dashboard session. */
export const PUT = route(async (req: Request) => {
  const caller: Caller = await requireUserOrExtension(req);
  const body = await parseBody(req, PutSchema);
  if (caller.kind === "extension") {
    const keys = Object.keys(body);
    if (keys.some((k) => k !== "kill_switch"))
      throw new HttpError(403, "Extension may only change the kill switch");
  }
  const { window_override_minutes, ...rest } = body;
  const s = await getSettings();
  await db
    .update(automationSettings)
    .set({
      ...rest,
      ...(window_override_minutes !== undefined
        ? {
            window_override_until: window_override_minutes
              ? new Date(Date.now() + window_override_minutes * 60_000)
              : null,
            next_run_after: null,
          }
        : {}),
    })
    .where(eq(automationSettings.id, s.id));
  return json({ ok: true });
});
