const STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "your",
  "you",
  "please",
  "enter",
  "provide",
  "of",
  "do",
  "are",
  "is",
  "what",
  "to",
  "in",
  "for",
  "if",
  "any",
  "this",
  "role",
  "position",
  "company",
]);

/**
 * Normalize a form label or question for matching: lower-case, strip required markers,
 * punctuation and filler words, collapse whitespace.
 */
export function normalizeLabel(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .toLowerCase()
    .replace(/\(required\)|\(optional\)|\*/g, " ")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9+#\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOP_WORDS.has(w))
    .join(" ")
    .trim();
}

/** Token set used for fuzzy overlap scoring. */
export function tokens(raw: string): Set<string> {
  return new Set(normalizeLabel(raw).split(" ").filter(Boolean));
}

/** Jaccard similarity of two label token sets (0..1). */
export function similarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

/** Normalize company / title / location for dedupe keys. */
export function normalizeKeyPart(raw: string | null | undefined): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|gmbh|plc)\b\.?/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Normalize an apply URL: drop query, hash and trailing slash. */
export function normalizeUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  try {
    const u = new URL(raw);
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
  } catch {
    return raw.trim().toLowerCase();
  }
}
