import { RunnerReportSchema } from "@applypilot/shared";
import { json, parseBody, requireExtension, route } from "@/lib/api";
import { getSettings } from "@/lib/data";
import { reportResult } from "@/lib/runner";

/** Result: submitted / needs_review (reason) / failed; releases the lease. */
export const POST = route(async (req: Request) => {
  await requireExtension(req);
  const body = await parseBody(req, RunnerReportSchema);
  await reportResult(body);
  const s = await getSettings();
  return json({ ok: true, next_run_after: s.next_run_after?.toISOString() ?? null });
});
