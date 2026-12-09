import { AUTO_SUBMIT_ATS, JobStatusSchema, QueueSchema } from "@applypilot/shared";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { HttpError, json, parseBody, requireUser, route } from "@/lib/api";
import { signedFileUrl } from "@/lib/blob";
import { logEvent } from "@/lib/data";
import { db } from "@/lib/db/client";
import { jobs } from "@/lib/db/schema";
import { getJobDetail } from "@/lib/queries";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  const detail = await getJobDetail(id);
  if (!detail) throw new HttpError(404, "Not found");
  return json({
    ...detail,
    applications: detail.applications.map((a) => ({
      ...a,
      screenshot_url: a.screenshot_url ? signedFileUrl("screenshot", a.id) : null,
    })),
  });
});

const PatchSchema = z.object({
  status: JobStatusSchema.optional(),
  queue: QueueSchema.optional(),
  review_reason: z.string().max(500).nullable().optional(),
});

/** Change status or queue by hand (F7.4, F7.5). */
export const PATCH = route(async (req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  const body = await parseBody(req, PatchSchema);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
  if (!job) throw new HttpError(404, "Not found");

  const update: Partial<typeof jobs.$inferInsert> = { ...body };
  if (body.queue === "auto") {
    // Approve → auto queue is only possible on Greenhouse / Lever / Ashby (section 2).
    if (!AUTO_SUBMIT_ATS.includes(job.ats_type)) {
      throw new HttpError(400, `${job.ats_type} jobs can't be auto-submitted; use Open (one-click apply)`);
    }
    if (job.scam_flag) throw new HttpError(400, "Scam-flagged jobs never auto-apply");
    update.status = "queued";
    update.review_reason = null;
    update.lease_until = null;
    update.attempts = 0;
  }
  if (body.status === "skipped") update.queue = "none";
  await db.update(jobs).set(update).where(eq(jobs.id, id));
  if (body.status && body.status !== job.status) {
    await logEvent("status_changed", id, { from: job.status, to: body.status, by: "me" });
  }
  if (body.queue && body.queue !== job.queue) await logEvent("queued", id, { queue: body.queue, by: "me" });
  return json({ ok: true });
});
