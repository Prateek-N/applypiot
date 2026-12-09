import { convert } from "html-to-text";

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  "#39": "'",
  nbsp: " ",
  apos: "'",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|#39|nbsp|apos);/g, (_, e: string) => ENTITIES[e] ?? _);
}

/** Clean job-description HTML into plain text before scoring (section 6.3: html-to-text). */
export function htmlToPlain(html: string | null | undefined, maxChars = 30_000): string {
  if (!html) return "";
  // Greenhouse returns entity-escaped HTML; decode once before conversion.
  const decoded = /&lt;[a-z/]/i.test(html) ? decodeEntities(html) : html;
  return convert(decoded, {
    wordwrap: false,
    selectors: [
      { selector: "a", options: { ignoreHref: true } },
      { selector: "img", format: "skip" },
    ],
  })
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxChars);
}

/** Rough token budget: ~4 chars/token. Trims the job text to about 3,000 tokens for scoring. */
export function clipTokens(text: string, tokens: number): string {
  const max = tokens * 4;
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}
