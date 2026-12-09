import { json, requireCron, route } from "@/lib/api";
import { chainNext } from "@/lib/cron";
import { runScoutBatch, saveCronState } from "@/lib/pipeline";

export const maxDuration = 300;

/** 23:00 — pull new postings from all sources; dedupe; insert (section 3.3 step 1). */
export const GET = route(async (req: Request) => {
  requireCron(req);
  const cursor = Number(new URL(req.url).searchParams.get("cursor") ?? 0) || 0;
  const result = await runScoutBatch(cursor);
  await saveCronState("scout", result.next_cursor ?? 0, result);
  chainNext("/api/cron/scout", result.next_cursor);
  return json(result);
});
