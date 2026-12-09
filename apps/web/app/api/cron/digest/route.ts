import { json, requireCron, route } from "@/lib/api";
import { sendDigest } from "@/lib/digest";

/** 07:00 — morning summary (F8.3). */
export const GET = route(async (req: Request) => {
  requireCron(req);
  return json(await sendDigest());
});
