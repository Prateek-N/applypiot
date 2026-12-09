import { json, requireCron, route } from "@/lib/api";
import { syncGmail } from "@/lib/gmail";

export const maxDuration = 300;

/** Hourly — sync and classify emails (F8.1, F8.2). On Hobby, call from GitHub Actions or cron-job.org. */
export const GET = route(async (req: Request) => {
  requireCron(req);
  return json(await syncGmail());
});
