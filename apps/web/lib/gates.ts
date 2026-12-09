import {
  type AtsType,
  AUTO_SUBMIT_ATS,
  AUTO_SUBMIT_CONFIDENCE,
  DEFAULT_SHORT_ANSWER_CHARS,
  type FieldDescriptor,
  type FieldFill,
  type GateResult,
} from "@applypilot/shared";

export interface GateInput {
  fields: FieldDescriptor[];
  fills: FieldFill[];
  /** answer_bank ids that are sensitive and NOT auto_ok */
  blockedSensitiveIds: Set<string>;
  unsupportedClaims: string[];
  bannedPhrasesFound: string[];
  coverLetterWords: number | null;
  score: number | null;
  minScore: number;
  scamFlag: boolean;
  atsType: AtsType;
}

function isEmpty(v: FieldFill["value"]): boolean {
  return v === null || v === "" || (Array.isArray(v) && v.length === 0);
}

/** Quality gates before any auto-submit (section 10). Every failure becomes a review-queue reason. */
export function runGates(i: GateInput): GateResult {
  const reasons: string[] = [];
  const bySelector = new Map(i.fills.map((f) => [f.selector, f]));

  if (!AUTO_SUBMIT_ATS.includes(i.atsType)) reasons.push(`Auto-submit is not allowed on ${i.atsType}`);

  // 1. Every required field has a confident value.
  for (const field of i.fields.filter((f) => f.required)) {
    const fill = bySelector.get(field.selector);
    if (!fill || isEmpty(fill.value)) {
      reasons.push(`Required field has no answer: "${field.label}"`);
    } else if (fill.needs_human) {
      reasons.push(`Needs my answer: "${field.label}"`);
    } else if (fill.confidence < AUTO_SUBMIT_CONFIDENCE) {
      reasons.push(`Low confidence (${fill.confidence.toFixed(2)}): "${field.label}"`);
    }
  }

  // 2. No sensitive answers unless marked auto_ok.
  for (const fill of i.fills) {
    if (fill.answer_id && i.blockedSensitiveIds.has(fill.answer_id) && !isEmpty(fill.value)) {
      reasons.push(`Sensitive answer not approved for auto-submit: "${fill.label}"`);
    }
  }

  // 3. Fact check.
  for (const claim of i.unsupportedClaims) reasons.push(`Claim not in profile: ${claim}`);

  // 4. Banned phrases and lengths.
  if (i.bannedPhrasesFound.length) reasons.push(`Banned phrases: ${i.bannedPhrasesFound.join(", ")}`);
  if (i.coverLetterWords !== null && (i.coverLetterWords < 120 || i.coverLetterWords > 200)) {
    reasons.push(`Cover letter is ${i.coverLetterWords} words (needs 120–200)`);
  }
  for (const field of i.fields) {
    const fill = bySelector.get(field.selector);
    if (typeof fill?.value === "string" && field.type !== "file") {
      const limit = field.maxlength ?? (field.type === "textarea" ? null : DEFAULT_SHORT_ANSWER_CHARS);
      if (limit && fill.value.length > limit) reasons.push(`Answer too long for "${field.label}"`);
    }
  }

  // 5. Score and scam.
  if (i.score === null) reasons.push("Job has not been scored");
  else if (i.score < i.minScore) reasons.push(`Match score ${i.score} below ${i.minScore}`);
  if (i.scamFlag) reasons.push("Job flagged as possible scam");

  return { pass: reasons.length === 0, reasons: [...new Set(reasons)] };
}

/** Case-insensitive whole-phrase search for banned phrases (F2.3). */
export function findBannedPhrases(text: string, banned: string[]): string[] {
  const lower = text.toLowerCase();
  return banned.filter((p) => {
    const t = p.trim().toLowerCase();
    if (!t) return false;
    const escaped = t.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[^a-z])${escaped}([^a-z]|$)`).test(lower);
  });
}
