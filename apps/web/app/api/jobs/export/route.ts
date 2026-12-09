import { asc, eq } from "drizzle-orm";
import { requireUser, route } from "@/lib/api";
import { db } from "@/lib/db/client";
import { applications, jobs } from "@/lib/db/schema";

function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  // Neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Export all jobs and applications to CSV (F7.7). */
export const GET = route(async () => {
  await requireUser();
  const rows = await db
    .select({
      job_id: jobs.id,
      company: jobs.company,
      title: jobs.title,
      location: jobs.location,
      source: jobs.source,
      ats_type: jobs.ats_type,
      score: jobs.score,
      status: jobs.status,
      queue: jobs.queue,
      apply_url: jobs.apply_url,
      found_at: jobs.created_at,
      submitted_by: applications.submitted_by,
      submitted_at: applications.submitted_at,
      cover_letter: applications.cover_letter,
      answers: applications.answers,
    })
    .from(jobs)
    .leftJoin(applications, eq(applications.job_id, jobs.id))
    .orderBy(asc(jobs.created_at));
  const header = Object.keys(rows[0] ?? { job_id: "" });
  const lines = [
    header.join(","),
    ...rows.map((r) => header.map((h) => csvCell(r[h as keyof typeof r])).join(",")),
  ];
  return new Response(lines.join("\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="applypilot-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  });
});
