import { json, requireUser, route } from "@/lib/api";
import { signedFileUrl } from "@/lib/blob";
import { listResumes } from "@/lib/jobs";

export const GET = route(async () => {
  await requireUser();
  const rows = await listResumes();
  return json(
    rows.map((r) => ({
      id: r.id,
      label: r.label,
      tags: r.tags,
      filename: r.filename,
      is_default: r.is_default,
      created_at: r.created_at,
      url: signedFileUrl("resume", r.id),
    })),
  );
});
