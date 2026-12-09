import { JobStatusSchema, QueueSchema } from "@applypilot/shared";
import { json, requireUser, route } from "@/lib/api";
import { listJobs } from "@/lib/queries";

export const GET = route(async (req: Request) => {
  await requireUser();
  const p = new URL(req.url).searchParams;
  const status = JobStatusSchema.safeParse(p.get("status"));
  const queue = QueueSchema.safeParse(p.get("queue"));
  return json(
    await listJobs({
      q: p.get("q") ?? undefined,
      status: status.success ? status.data : undefined,
      queue: queue.success ? queue.data : undefined,
      ats: p.get("ats") ?? undefined,
      source: p.get("source") ?? undefined,
      limit: Number(p.get("limit")) || undefined,
      offset: Number(p.get("offset")) || undefined,
    }),
  );
});
