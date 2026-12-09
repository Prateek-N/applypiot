import { type AtsType, dedupeKey, detectAts, PER_COMPANY_WINDOW_DAYS, urlKey } from "@applypilot/shared";
import { and, desc, eq, gte, ilike, or, sql } from "drizzle-orm";
import { logEvent } from "@/lib/data";
import { db } from "@/lib/db/client";
import { applications, type Job, jobs, type ResumeVersion, resumeVersions } from "@/lib/db/schema";
import { scamCheck } from "@/lib/matcher/scam";
import type { ScoutedJob } from "@/lib/scouts";

/** Insert a scouted job unless it is a duplicate by dedupe key or apply URL (F3.4). */
export async function insertJobIfNew(j: ScoutedJob): Promise<Job | null> {
  const key = dedupeKey(j.company, j.title, j.location);
  const uKey = urlKey(j.apply_url);
  const [dupe] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(or(eq(jobs.dedupe_key, key), eq(jobs.url_key, uKey)))
    .limit(1);
  if (dupe) return null;
  const scam = scamCheck(j);
  const [row] = await db
    .insert(jobs)
    .values({
      source: j.source,
      external_id: j.external_id,
      dedupe_key: key,
      url_key: uKey,
      company: j.company,
      title: j.title,
      location: j.location,
      remote: j.remote,
      salary_min: j.salary_min,
      salary_max: j.salary_max,
      description: j.description,
      apply_url: j.apply_url,
      ats_type: detectAts(j.apply_url),
      posted_at: j.posted_at,
      scam_flag: scam.length > 0,
      scam_reasons: scam,
    })
    .onConflictDoNothing()
    .returning();
  if (row) await logEvent("scouted", row.id, { source: j.source });
  return row ?? null;
}

/** Find the job for the page I'm on, or create it (one-click apply on a job not yet in the DB). */
export async function findOrCreateJobForPage(input: {
  jobId?: string | null;
  url: string;
  company?: string | null;
  title?: string | null;
  description?: string | null;
  ats?: AtsType;
}): Promise<Job> {
  if (input.jobId) {
    const [j] = await db.select().from(jobs).where(eq(jobs.id, input.jobId)).limit(1);
    if (j) return j;
  }
  const uKey = urlKey(input.url);
  // Apply pages often live at <posting>/apply or <posting>/application.
  const postingKey = uKey.replace(/\/(apply|application)$/, "");
  const [byUrl] = await db
    .select()
    .from(jobs)
    .where(or(eq(jobs.url_key, uKey), eq(jobs.url_key, postingKey), ilike(jobs.url_key, `${postingKey}/%`)))
    .orderBy(desc(jobs.created_at))
    .limit(1);
  if (byUrl) return byUrl;

  const company = input.company?.trim() || new URL(input.url).hostname.replace(/^www\./, "");
  const title = input.title?.trim() || "Untitled role";
  const key = dedupeKey(company, title, null);
  const [existing] = await db.select().from(jobs).where(eq(jobs.dedupe_key, key)).limit(1);
  if (existing) return existing;
  const scam = scamCheck({ description: input.description ?? "", apply_url: input.url, source: "extension" });
  const [row] = await db
    .insert(jobs)
    .values({
      source: "extension",
      dedupe_key: key,
      url_key: uKey,
      company,
      title,
      description: input.description ?? null,
      apply_url: input.url,
      ats_type: input.ats ?? detectAts(input.url),
      scam_flag: scam.length > 0,
      scam_reasons: scam,
    })
    .returning();
  await logEvent("scouted", row!.id, { source: "extension" });
  return row!;
}

export async function companyApplications30d(company: string): Promise<number> {
  const since = new Date(Date.now() - PER_COMPANY_WINDOW_DAYS * 86_400_000);
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(applications)
    .innerJoin(jobs, eq(applications.job_id, jobs.id))
    .where(and(ilike(jobs.company, company), gte(applications.submitted_at, since)));
  return r?.n ?? 0;
}

/** Pick the resume version whose tags best match the job title (F1.3), else the default. */
export function pickResume(versions: ResumeVersion[], title: string, description = ""): ResumeVersion | null {
  if (!versions.length) return null;
  const hay = `${title} ${description.slice(0, 2000)}`.toLowerCase();
  let best: ResumeVersion | null = null;
  let bestScore = 0;
  for (const v of versions) {
    const score = v.tags.reduce(
      (s, t) =>
        t && hay.includes(t.toLowerCase()) ? s + (title.toLowerCase().includes(t.toLowerCase()) ? 3 : 1) : s,
      0,
    );
    if (score > bestScore) {
      best = v;
      bestScore = score;
    }
  }
  return best ?? versions.find((v) => v.is_default) ?? versions[0]!;
}

export async function listResumes(): Promise<ResumeVersion[]> {
  return db
    .select()
    .from(resumeVersions)
    .orderBy(desc(resumeVersions.is_default), desc(resumeVersions.created_at));
}
