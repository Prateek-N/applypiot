import { ApplicationLogSchema, looksLikeConfirmation } from "@applypilot/shared";
import { desc, eq } from "drizzle-orm";
import { HttpError, json, parseBody, requireUser, requireUserOrExtension, route } from "@/lib/api";
import { dataUrlToBuffer, putPrivate } from "@/lib/blob";
import { logEvent } from "@/lib/data";
import { db } from "@/lib/db/client";
import { applications, jobs } from "@/lib/db/schema";

export const GET = route(async () => {
  await requireUser();
  const rows = await db
    .select({
      id: applications.id,
      job_id: applications.job_id,
      submitted_by: applications.submitted_by,
      submitted_at: applications.submitted_at,
      company: jobs.company,
      title: jobs.title,
    })
    .from(applications)
    .innerJoin(jobs, eq(applications.job_id, jobs.id))
    .orderBy(desc(applications.submitted_at))
    .limit(500);
  return json(rows);
});

/** Log a submission: answers, screenshot, confirmation text (section 9). */
export const POST = route(async (req: Request) => {
  await requireUserOrExtension(req);
  const body = await parseBody(req, ApplicationLogSchema);
  const [job] = await db.select().from(jobs).where(eq(jobs.id, body.job_id)).limit(1);
  if (!job) throw new HttpError(404, "Job not found");

  let screenshotUrl: string | null = null;
  if (body.screenshot) {
    const img = dataUrlToBuffer(body.screenshot);
    if (img && img.buffer.length < 8 * 1024 * 1024) {
      screenshotUrl = await putPrivate(`screenshots/${job.id}.png`, img.buffer, img.contentType);
    }
  }
  const confirmed = body.confirmation_text ? looksLikeConfirmation(body.confirmation_text) : false;
  const [row] = await db
    .insert(applications)
    .values({
      job_id: job.id,
      resume_version_id: body.resume_version_id ?? null,
      cover_letter: body.cover_letter ?? null,
      answers: body.answers,
      submitted_by: body.submitted_by,
      submitted_at: new Date(),
      screenshot_url: screenshotUrl,
      confirmation_text: body.confirmation_text?.slice(0, 5000) ?? null,
    })
    .returning({ id: applications.id });
  await db
    .update(jobs)
    .set({ status: "applied", queue: "none", lease_until: null, review_reason: null })
    .where(eq(jobs.id, job.id));
  await logEvent("submitted", job.id, { by: body.submitted_by, confirmed, application_id: row!.id });
  return json({ id: row!.id, confirmed }, { status: 201 });
});
