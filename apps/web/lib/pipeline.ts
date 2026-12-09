import { normalizeKeyPart } from "@applypilot/shared";
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { getPreferences, getProfile, getSettings, logEvent } from "@/lib/data";
import { db } from "@/lib/db/client";
import { applications, cronState, jobs, type WatchlistEntry } from "@/lib/db/schema";
import { companyApplications30d, insertJobIfNew } from "@/lib/jobs";
import { llmConfigured } from "@/lib/llm/llm";
import { hardFilter } from "@/lib/matcher/filters";
import { decideQueue } from "@/lib/matcher/queue";
import { profileSummary, scoreJob } from "@/lib/matcher/score";
import { scoutBoard, scoutJSearch } from "@/lib/scouts";
import { startOfLocalDay } from "@/lib/time";

export const BATCH_SIZE = 25;

type ScoutTask =
  | { kind: "board"; entry: WatchlistEntry }
  | { kind: "jsearch"; query: string; country: string };

export interface BatchResult {
  processed: number;
  inserted?: number;
  scored?: number;
  queued_auto?: number;
  queued_review?: number;
  errors: string[];
  next_cursor: number | null;
}

/** Scout one batch of 25 sources (section 12: batches of 25 per call, self-chaining with a cursor). */
export async function runScoutBatch(cursor: number): Promise<BatchResult> {
  const prefs = await getPreferences();
  const tasks: ScoutTask[] = [
    ...prefs.watchlist.map((entry) => ({ kind: "board" as const, entry })),
    ...prefs.jsearch_queries
      .filter(Boolean)
      .map((query) => ({ kind: "jsearch" as const, query, country: prefs.jsearch_country })),
  ];
  const slice = tasks.slice(cursor, cursor + BATCH_SIZE);
  const errors: string[] = [];
  let inserted = 0;

  await Promise.all(
    slice.map(async (task) => {
      try {
        const found =
          task.kind === "board"
            ? ((await scoutBoard(task.entry)) ?? [])
            : await scoutJSearch(task.query, task.country);
        if (task.kind === "board" && found.length === 0) return;
        for (const j of found) if (await insertJobIfNew(j)) inserted++;
      } catch (err) {
        const label =
          task.kind === "board" ? `${task.entry.ats}:${task.entry.slug}` : `jsearch:${task.query}`;
        errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200));
      }
    }),
  );
  const next = cursor + BATCH_SIZE < tasks.length ? cursor + BATCH_SIZE : null;
  return { processed: slice.length, inserted, errors, next_cursor: next };
}

/** Filter, score and queue one batch of 25 unscored jobs (section 3.3 steps 2–3). */
export async function runScoreBatch(): Promise<BatchResult> {
  const [prefs, profileRow, settings] = await Promise.all([getPreferences(), getProfile(), getSettings()]);
  const batch = await db.select().from(jobs).where(isNull(jobs.scored_at)).limit(BATCH_SIZE);
  const errors: string[] = [];
  if (!batch.length) return { processed: 0, scored: 0, errors, next_cursor: null };

  const summary = profileSummary(profileRow.data);
  const now = new Date();
  const dayStart = startOfLocalDay(now, settings.timezone);
  const [backlog] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(jobs)
    .where(and(eq(jobs.queue, "auto"), eq(jobs.status, "queued")));
  const [submittedToday] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(applications)
    .where(and(eq(applications.submitted_by, "auto"), gte(applications.submitted_at, dayStart)));
  let autoQueued = (backlog?.n ?? 0) + (submittedToday?.n ?? 0);
  let scored = 0;
  let qa = 0;
  let qr = 0;
  const include = new Set(prefs.include_companies.map(normalizeKeyPart));

  // Sequential decisions keep the daily-cap count exact; scoring calls run 5 at a time.
  const filtered = batch.map((job) => ({ job, filter: hardFilter(job, prefs, now) }));
  const toScore = filtered.filter((f) => !f.filter);
  const scores = new Map<string, Awaited<ReturnType<typeof scoreJob>> | Error>();
  if (llmConfigured()) {
    for (let i = 0; i < toScore.length; i += 5) {
      await Promise.all(
        toScore.slice(i, i + 5).map(async ({ job }) => {
          try {
            scores.set(job.id, await scoreJob(job, summary, prefs.seniority));
          } catch (err) {
            scores.set(job.id, err instanceof Error ? err : new Error(String(err)));
          }
        }),
      );
    }
  }

  for (const { job, filter } of filtered) {
    if (filter) {
      await db
        .update(jobs)
        .set({ scored_at: now, score_reasons: { reasons: [], missing: [], filtered: filter } })
        .where(eq(jobs.id, job.id));
      continue;
    }
    const s = scores.get(job.id);
    if (!s) {
      errors.push(`${job.id}: no LLM configured`);
      continue;
    }
    if (s instanceof Error) {
      errors.push(`${job.id}: ${s.message}`.slice(0, 200));
      continue;
    }
    scored++;
    const score = Math.min(100, s.score + (include.has(normalizeKeyPart(job.company)) ? 5 : 0));
    const decision = decideQueue({
      ats_type: job.ats_type,
      score,
      scam_flag: job.scam_flag,
      min_score: settings.min_score,
      daily_cap: settings.daily_cap,
      auto_queued_today: autoQueued,
      company_applications_30d: await companyApplications30d(job.company),
    });
    if (decision.queue === "auto") {
      autoQueued++;
      qa++;
    } else if (decision.queue === "review") qr++;
    await db
      .update(jobs)
      .set({
        score,
        score_reasons: { reasons: s.reasons, missing: s.missing, seniority_fit: s.seniority_fit },
        scored_at: now,
        queue: decision.queue,
        status: decision.status,
        review_reason: decision.reason,
      })
      .where(eq(jobs.id, job.id));
    await logEvent("scored", job.id, { score });
    if (decision.queue !== "none")
      await logEvent("queued", job.id, { queue: decision.queue, reason: decision.reason });
  }

  const [remaining] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(jobs)
    .where(isNull(jobs.scored_at));
  // Stop chaining when nothing in this batch made progress (e.g. LLM outage), to avoid a hot loop.
  const progressed = scored > 0 || filtered.some((f) => f.filter);
  return {
    processed: batch.length,
    scored,
    queued_auto: qa,
    queued_review: qr,
    errors,
    next_cursor: (remaining?.n ?? 0) > 0 && progressed ? 0 : null,
  };
}

export async function saveCronState(name: string, cursor: number, result: BatchResult) {
  await db
    .insert(cronState)
    .values({
      name,
      cursor,
      last_run_at: new Date(),
      last_result: result as unknown as Record<string, unknown>,
    })
    .onConflictDoUpdate({
      target: cronState.name,
      set: { cursor, last_run_at: new Date(), last_result: result as unknown as Record<string, unknown> },
    });
}
