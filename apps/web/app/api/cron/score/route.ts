import { json, requireCron, route } from "@/lib/api";
import { chainNext } from "@/lib/cron";
import { runScoreBatch, saveCronState } from "@/lib/pipeline";

export const maxDuration = 300;

/** 23:30 — hard filters, AI score, queue (section 3.3 steps 2–3). Re-calls itself while jobs remain. */
export const GET = route(async (req: Request) => {
  requireCron(req);
  const cursor = Number(new URL(req.url).searchParams.get("cursor") ?? 0) || 0;
  // Guard against runaway chains: at most 40 batches (1,000 jobs) per night.
  const result = await runScoreBatch();
  const next = result.next_cursor !== null && cursor < 40 ? cursor + 1 : null;
  await saveCronState("score", next ?? 0, result);
  chainNext("/api/cron/score", next);
  return json({ ...result, next_cursor: next });
});
