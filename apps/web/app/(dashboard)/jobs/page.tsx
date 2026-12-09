import { JobStatusSchema, QueueSchema } from "@applypilot/shared";
import { JobsTable } from "@/components/jobs-table";
import { listJobs } from "@/lib/queries";

export default async function JobsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const p = await searchParams;
  const status = JobStatusSchema.safeParse(p.status);
  const queue = QueueSchema.safeParse(p.queue);
  const rows = await listJobs({
    status: status.success ? status.data : undefined,
    queue: queue.success ? queue.data : undefined,
    ats: p.ats || undefined,
    source: p.source || undefined,
    limit: 2000,
  });
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Jobs</h1>
      <JobsTable
        rows={rows.map((r) => ({
          ...r,
          created_at: r.created_at.toISOString(),
          applied_at: r.applied_at ? new Date(r.applied_at).toISOString() : null,
        }))}
      />
    </div>
  );
}
