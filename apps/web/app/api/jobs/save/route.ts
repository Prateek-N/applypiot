import { SaveJobSchema } from "@applypilot/shared";
import { json, parseBody, requireUserOrExtension, route } from "@/lib/api";
import { findOrCreateJobForPage } from "@/lib/jobs";
import { htmlToPlain } from "@/lib/text";

/** "Save to ApplyPilot" from any page via the extension (F3.3). The job is scored in the next run. */
export const POST = route(async (req: Request) => {
  await requireUserOrExtension(req);
  const body = await parseBody(req, SaveJobSchema);
  const job = await findOrCreateJobForPage({
    url: body.url,
    company: body.company,
    title: body.title,
    description: body.description ? htmlToPlain(body.description) || body.description : null,
  });
  return json({ id: job.id, status: job.status }, { status: 201 });
});
