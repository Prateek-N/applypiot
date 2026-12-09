import { get, put } from "@vercel/blob";
import { hmac, safeEqual } from "@/lib/crypto";
import { appUrl } from "@/lib/env";

export type FileKind = "resume" | "screenshot";

/** Upload to the private Vercel Blob store (section 11: private blobs). */
export async function putPrivate(
  pathname: string,
  body: Buffer | Blob,
  contentType: string,
): Promise<string> {
  const res = await put(pathname, body, {
    access: "private",
    contentType,
    addRandomSuffix: true,
  });
  return res.url;
}

export async function getPrivate(url: string) {
  return get(url, { access: "private" });
}

/** Short-lived signed URL served by /api/files/[kind]/[id] (default 10 minutes). */
export function signedFileUrl(kind: FileKind, id: string, ttlSeconds = 600): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = hmac(`${kind}:${id}:${exp}`);
  return `${appUrl()}/api/files/${kind}/${id}?exp=${exp}&sig=${sig}`;
}

export function verifyFileSignature(
  kind: string,
  id: string,
  exp: string | null,
  sig: string | null,
): boolean {
  if (!exp || !sig) return false;
  const e = Number(exp);
  if (!Number.isFinite(e) || e < Date.now() / 1000) return false;
  return safeEqual(sig, hmac(`${kind}:${id}:${e}`));
}

export function dataUrlToBuffer(dataUrl: string): { buffer: Buffer; contentType: string } | null {
  const m = dataUrl.match(/^data:([a-z]+\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!m) return null;
  return { contentType: m[1]!, buffer: Buffer.from(m[2]!, "base64") };
}
