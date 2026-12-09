import { eq } from "drizzle-orm";
import { HttpError, requireUserOrExtension, route } from "@/lib/api";
import { getPrivate, verifyFileSignature } from "@/lib/blob";
import { db } from "@/lib/db/client";
import { applications, resumeVersions } from "@/lib/db/schema";

type Ctx = { params: Promise<{ kind: string; id: string }> };

/**
 * Serve private blobs (resumes, screenshots) through a signed, short-lived URL, or to a signed-in
 * dashboard / paired extension (section 11).
 */
export const GET = route(async (req: Request, ctx: Ctx) => {
  const { kind, id } = await ctx.params;
  const p = new URL(req.url).searchParams;
  if (!verifyFileSignature(kind, id, p.get("exp"), p.get("sig"))) await requireUserOrExtension(req);

  let url: string | null = null;
  let filename = "file";
  let contentType = "application/octet-stream";
  if (kind === "resume") {
    const [r] = await db.select().from(resumeVersions).where(eq(resumeVersions.id, id)).limit(1);
    if (r) {
      url = r.file_url;
      filename = r.filename;
      contentType = r.content_type;
    }
  } else if (kind === "screenshot") {
    const [a] = await db.select().from(applications).where(eq(applications.id, id)).limit(1);
    if (a?.screenshot_url) {
      url = a.screenshot_url;
      filename = `screenshot-${id}.png`;
      contentType = "image/png";
    }
  }
  if (!url) throw new HttpError(404, "Not found");
  const blob = await getPrivate(url);
  if (!blob || !("stream" in blob) || !blob.stream) throw new HttpError(404, "Not found");
  return new Response(blob.stream as ReadableStream, {
    headers: {
      "content-type": contentType,
      "content-disposition": `${kind === "screenshot" ? "inline" : "attachment"}; filename="${filename.replace(/"/g, "")}"`,
      "cache-control": "private, max-age=300",
    },
  });
});
