import { eq, ne } from "drizzle-orm";
import { HttpError, json, requireUser, route } from "@/lib/api";
import { putPrivate } from "@/lib/blob";
import { getProfile } from "@/lib/data";
import { db } from "@/lib/db/client";
import { profile, resumeVersions } from "@/lib/db/schema";
import { llmConfigured } from "@/lib/llm/llm";
import { extractResumeText, parseResumeToProfile, RESUME_TYPES } from "@/lib/resume";

export const maxDuration = 120;

/**
 * Upload a resume (PDF or DOCX) to private Blob, extract text, and (optionally) have Claude parse it
 * into a profile draft that I review before saving (F1.1). Also creates a resume version (F1.3).
 */
export const POST = route(async (req: Request) => {
  await requireUser();
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "file is required");
  if (file.size > 8 * 1024 * 1024) throw new HttpError(413, "Resume must be under 8 MB");
  const kind =
    RESUME_TYPES[file.type] ??
    (/\.docx$/i.test(file.name) ? "docx" : /\.pdf$/i.test(file.name) ? "pdf" : null);
  if (!kind) throw new HttpError(415, "Upload a PDF or DOCX");

  const label = String(form.get("label") || file.name.replace(/\.[a-z]+$/i, ""));
  const tags = String(form.get("tags") || "")
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const parse = form.get("parse") !== "false";
  const buf = Buffer.from(await file.arrayBuffer());
  const text = await extractResumeText(buf, kind);
  const url = await putPrivate(`resumes/${file.name}`, buf, file.type || "application/octet-stream");

  const existing = await db.select({ id: resumeVersions.id }).from(resumeVersions).limit(1);
  const makeDefault = form.get("is_default") === "true" || existing.length === 0;
  const [version] = await db
    .insert(resumeVersions)
    .values({
      label,
      tags,
      file_url: url,
      filename: file.name,
      content_type: file.type || (kind === "pdf" ? "application/pdf" : "application/octet-stream"),
      parsed_text: text,
      is_default: makeDefault,
    })
    .returning();
  if (makeDefault) {
    await db.update(resumeVersions).set({ is_default: false }).where(ne(resumeVersions.id, version!.id));
  }

  let draft = null;
  if (parse) {
    if (!llmConfigured()) throw new HttpError(503, "No LLM API key configured");
    draft = await parseResumeToProfile(text);
    // Keep the old profile until I confirm; store the draft only if the profile is still empty.
    const p = await getProfile();
    if (!p.data.contact.email && !p.data.experience.length) {
      await db.update(profile).set({ data: draft }).where(eq(profile.id, p.id));
    }
  }
  return json({ version_id: version!.id, profile_draft: draft, text_chars: text.length });
});
