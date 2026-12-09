import { eq } from "drizzle-orm";
import { HttpError, json, requireUser, route } from "@/lib/api";
import { getProfile } from "@/lib/data";
import { db } from "@/lib/db/client";
import { jobs } from "@/lib/db/schema";
import { createGmailDraft } from "@/lib/gmail";
import { generateCoverLetter } from "@/lib/writing";

export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

/** Email-only postings: draft a cover email into Gmail Drafts for me to send (F8.4). Never sends. */
export const POST = route(async (_req: Request, ctx: Ctx) => {
  await requireUser();
  const { id } = await ctx.params;
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
  if (!job) throw new HttpError(404, "Not found");
  const to = job.apply_url.startsWith("mailto:")
    ? decodeURIComponent(job.apply_url.slice(7).split("?")[0]!)
    : (job.description?.match(/[\w.+-]+@[\w-]+\.[\w.]+/)?.[0] ?? null);
  if (!to) throw new HttpError(400, "No email address found in this posting");
  const p = await getProfile();
  const letter = await generateCoverLetter({
    profile: p.data,
    tone: p.tone_profile,
    samples: p.writing_samples,
    banned: p.banned_phrases,
    company: job.company,
    title: job.title,
    jobText: job.description ?? "",
  });
  if (!letter.text) throw new HttpError(422, "Could not draft a truthful letter from the profile");
  const name = `${p.data.contact.first_name} ${p.data.contact.last_name}`.trim();
  const draftId = await createGmailDraft(
    to,
    `Application: ${job.title}${name ? ` — ${name}` : ""}`,
    letter.text,
  );
  if (!draftId) throw new HttpError(409, "Connect Gmail in Settings first");
  return json({ draft_id: draftId, to });
});
