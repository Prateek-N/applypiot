import { FillPlanRequestSchema } from "@applypilot/shared";
import { json, parseBody, requireUserOrExtension, route } from "@/lib/api";
import { buildFillPlan } from "@/lib/fill-plan";

export const maxDuration = 120;

/** In: page URL, ATS type, field list, job text. Out: value + confidence per field, resume URL, cover letter. */
export const POST = route(async (req: Request) => {
  await requireUserOrExtension(req);
  const body = await parseBody(req, FillPlanRequestSchema);
  return json(await buildFillPlan(body));
});
