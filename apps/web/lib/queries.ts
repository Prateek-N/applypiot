import type { JobStatus, Queue } from "@applypilot/shared";
import { and, asc, desc, eq, gte, ilike, or, type SQL, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { applications, emailMessages, events, jobs } from "@/lib/db/schema";

export interface JobFilters {
  q?: string;
  status?: JobStatus;
  queue?: Queue;
  ats?: string;
  source?: string;
  limit?: number;
  offset?: number;
}

export async function listJobs(f: JobFilters) {
  const where: SQL[] = [];
  if (f.q) {
    const like = `%${f.q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(jobs.company, like), ilike(jobs.title, like), ilike(jobs.location, like))!);
  }
  if (f.status) where.push(eq(jobs.status, f.status));
  if (f.queue) where.push(eq(jobs.queue, f.queue));
  if (f.ats) where.push(eq(jobs.ats_type, f.ats as never));
  if (f.source) where.push(eq(jobs.source, f.source));
  const lastApplied = sql<Date | null>`(select max(${applications.submitted_at}) from ${applications} where ${applications.job_id} = ${jobs.id})`;
  return db
    .select({
      id: jobs.id,
      company: jobs.company,
      title: jobs.title,
      location: jobs.location,
      source: jobs.source,
      ats_type: jobs.ats_type,
      score: jobs.score,
      status: jobs.status,
      queue: jobs.queue,
      review_reason: jobs.review_reason,
      scam_flag: jobs.scam_flag,
      apply_url: jobs.apply_url,
      created_at: jobs.created_at,
      applied_at: lastApplied,
    })
    .from(jobs)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(jobs.created_at))
    .limit(Math.min(f.limit ?? 500, 2000))
    .offset(f.offset ?? 0);
}

export async function getJobDetail(id: string) {
  const [job] = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
  if (!job) return null;
  const [apps, evts, emails] = await Promise.all([
    db
      .select()
      .from(applications)
      .where(eq(applications.job_id, id))
      .orderBy(desc(applications.submitted_at)),
    db.select().from(events).where(eq(events.job_id, id)).orderBy(asc(events.created_at)),
    db
      .select()
      .from(emailMessages)
      .where(eq(emailMessages.job_id, id))
      .orderBy(desc(emailMessages.received_at)),
  ]);
  return { job, applications: apps, events: evts, emails };
}

/** Home numbers (F7.1): today's counts and a 30-day applications series. */
export async function homeStats(dayStart: Date) {
  const n = sql<number>`count(*)::int`;
  const [found] = await db.select({ n }).from(jobs).where(gte(jobs.created_at, dayStart));
  const [queued] = await db.select({ n }).from(jobs).where(eq(jobs.status, "queued"));
  const [applied] = await db.select({ n }).from(applications).where(gte(applications.submitted_at, dayStart));
  const [failed] = await db
    .select({ n })
    .from(events)
    .where(and(eq(events.type, "failed"), gte(events.created_at, dayStart)));
  const [interviews] = await db.select({ n }).from(jobs).where(eq(jobs.status, "interview"));
  const [review] = await db
    .select({ n })
    .from(jobs)
    .where(and(eq(jobs.queue, "review"), eq(jobs.status, "queued")));
  const since = new Date(dayStart.getTime() - 29 * 86_400_000);
  const series = await db
    .select({
      day: sql<string>`to_char(date_trunc('day', ${applications.submitted_at}), 'YYYY-MM-DD')`,
      auto: sql<number>`count(*) filter (where ${applications.submitted_by} = 'auto')::int`,
      me: sql<number>`count(*) filter (where ${applications.submitted_by} = 'me')::int`,
    })
    .from(applications)
    .where(gte(applications.submitted_at, since))
    .groupBy(sql`1`)
    .orderBy(sql`1`);
  const funnel = await db.select({ status: jobs.status, n }).from(jobs).groupBy(jobs.status);
  return {
    found: found?.n ?? 0,
    queued: queued?.n ?? 0,
    applied: applied?.n ?? 0,
    failed: failed?.n ?? 0,
    interviews: interviews?.n ?? 0,
    review: review?.n ?? 0,
    series,
    funnel,
  };
}

export async function suspiciousEmails() {
  return db
    .select()
    .from(emailMessages)
    .where(eq(emailMessages.suspicious, true))
    .orderBy(desc(emailMessages.received_at))
    .limit(10);
}
