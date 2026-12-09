import {
  HARD_DAILY_CAP,
  LEASE_MINUTES,
  MAX_GAP_MINUTES,
  MIN_GAP_MINUTES,
  PER_COMPANY_LIMIT,
  type RunnerClaim,
  type RunnerReport,
} from "@applypilot/shared";
import { and, eq, gte, lt, sql } from "drizzle-orm";
import { getSettings, logEvent } from "@/lib/data";
import { db } from "@/lib/db/client";
import { type AutomationSettings, applications, automationSettings, type Job, jobs } from "@/lib/db/schema";
import { companyApplications30d } from "@/lib/jobs";
import { inWindow, randomGapMs, startOfLocalDay } from "@/lib/time";

const MAX_ATTEMPTS = 2;

export async function autoSubmittedToday(s: AutomationSettings, now = new Date()): Promise<number> {
  const [r] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(applications)
    .where(
      and(
        eq(applications.submitted_by, "auto"),
        gte(applications.submitted_at, startOfLocalDay(now, s.timezone)),
      ),
    );
  return r?.n ?? 0;
}

export function windowOpen(s: AutomationSettings, now = new Date()): boolean {
  if (s.window_override_until && s.window_override_until > now) return true;
  return inWindow(now, s.window_start, s.window_end, s.timezone);
}

/** Expired leases go back to the queue (or to review after too many attempts). */
async function releaseStaleLeases(now: Date) {
  const stale = await db
    .select({ id: jobs.id, attempts: jobs.attempts })
    .from(jobs)
    .where(and(eq(jobs.status, "applying"), lt(jobs.lease_until, now)));
  for (const j of stale) {
    const giveUp = j.attempts >= MAX_ATTEMPTS;
    await db
      .update(jobs)
      .set(
        giveUp
          ? { status: "failed", queue: "review", lease_until: null, review_reason: "Runner timed out twice" }
          : { status: "queued", lease_until: null },
      )
      .where(eq(jobs.id, j.id));
    if (giveUp) await logEvent("failed", j.id, { reason: "lease expired" });
  }
}

function empty(reason: string, s: AutomationSettings): RunnerClaim {
  return {
    job: null,
    reason,
    next_run_after: s.next_run_after?.toISOString() ?? null,
    kill_switch: s.kill_switch,
  };
}

/**
 * Atomically lease the next auto-queue job if window, cap and kill switch allow (section 9).
 * A single UPDATE … WHERE id = (SELECT … FOR UPDATE SKIP LOCKED) is atomic even over Neon's HTTP driver.
 */
export async function claimNext(now = new Date()): Promise<RunnerClaim> {
  const s = await getSettings();
  if (s.kill_switch) return empty("Kill switch is on", s);
  if (!s.auto_submit) return empty("Auto-submit is off", s);
  if (!windowOpen(s, now)) return empty(`Outside overnight window ${s.window_start}–${s.window_end}`, s);
  if (s.next_run_after && s.next_run_after > now) return empty("Waiting for random gap", s);

  const cap = Math.min(s.daily_cap, HARD_DAILY_CAP);
  if ((await autoSubmittedToday(s, now)) >= cap) return empty(`Daily cap of ${cap} reached`, s);

  await releaseStaleLeases(now);

  for (let i = 0; i < 5; i++) {
    const res = await db.execute(sql`
      UPDATE jobs SET status = 'applying', lease_until = now() + make_interval(mins => ${LEASE_MINUTES}),
        attempts = attempts + 1, updated_at = now()
      WHERE id = (
        SELECT id FROM jobs
        WHERE queue = 'auto' AND status = 'queued' AND scam_flag = false
          AND (lease_until IS NULL OR lease_until < now())
        ORDER BY score DESC NULLS LAST, created_at ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, apply_url, company, title, ats_type`);
    const row = (res.rows as Array<Pick<Job, "id" | "apply_url" | "company" | "title" | "ats_type">>)[0];
    if (!row) return empty("Auto queue is empty", s);

    // Per-company limit re-checked at claim time (section 2).
    if ((await companyApplications30d(row.company)) >= PER_COMPANY_LIMIT) {
      await db
        .update(jobs)
        .set({
          status: "queued",
          queue: "review",
          lease_until: null,
          review_reason: "Company limit (2 per 30 days)",
        })
        .where(eq(jobs.id, row.id));
      continue;
    }
    await logEvent("fill_started", row.id, { by: "runner" });
    return { job: row, reason: null, next_run_after: null, kill_switch: false };
  }
  return empty("No eligible job", s);
}

/** Runner result: submitted / needs_review (reason) / failed; releases the lease (section 9). */
export async function reportResult(r: RunnerReport, now = new Date()): Promise<void> {
  const [job] = await db.select().from(jobs).where(eq(jobs.id, r.job_id)).limit(1);
  if (!job) return;
  if (r.result === "submitted") {
    await db
      .update(jobs)
      .set({ status: "applied", queue: "none", lease_until: null, review_reason: null })
      .where(eq(jobs.id, job.id));
  } else if (r.result === "needs_review") {
    await db
      .update(jobs)
      .set({
        status: "queued",
        queue: "review",
        lease_until: null,
        review_reason: r.reason ?? "Needs review",
      })
      .where(eq(jobs.id, job.id));
    await logEvent("queued", job.id, { queue: "review", reason: r.reason });
  } else {
    await db
      .update(jobs)
      .set({
        status: "failed",
        queue: "review",
        lease_until: null,
        review_reason: r.reason ?? "Runner failed",
      })
      .where(eq(jobs.id, job.id));
    await logEvent("failed", job.id, { reason: r.reason });
  }
  // Random 2–6 minute gap before the next overnight attempt.
  await db
    .update(automationSettings)
    .set({ next_run_after: new Date(now.getTime() + randomGapMs(MIN_GAP_MINUTES, MAX_GAP_MINUTES)) });
}
