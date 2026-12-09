import { normalizeKeyPart, normalizeUrl } from "./normalize";

/** Dedupe key by normalized company + title + location (F3.4). */
export function dedupeKey(company: string, title: string, location: string | null | undefined): string {
  return [company, title, location ?? ""].map(normalizeKeyPart).join("|");
}

/** Secondary key on the apply URL (F3.4). */
export function urlKey(applyUrl: string | null | undefined): string {
  return normalizeUrl(applyUrl);
}
