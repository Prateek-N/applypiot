import { json, requireExtension, route } from "@/lib/api";
import { claimNext } from "@/lib/runner";

/** Atomically lease the next auto-queue job if window, cap and kill switch allow; else job: null. */
export const POST = route(async (req: Request) => {
  await requireExtension(req);
  return json(await claimNext());
});
