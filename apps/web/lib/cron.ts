import { after } from "next/server";
import { appUrl } from "@/lib/env";

/** Self-chaining batches (section 12): re-call the route with the next cursor after responding. */
export function chainNext(path: string, cursor: number | null) {
  if (cursor === null) return;
  const secret = process.env.CRON_SECRET;
  after(async () => {
    try {
      await fetch(`${appUrl()}${path}?cursor=${cursor}`, {
        headers: { authorization: `Bearer ${secret}` },
        signal: AbortSignal.timeout(5_000),
      });
    } catch {
      // The next request runs on its own; a timeout here is expected.
    }
  });
}
