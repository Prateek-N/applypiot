import { normalizeLabel, similarity } from "./normalize";
import type { FieldDescriptor, ProfileData } from "./schemas";

/* ------------------------------------------------------------------ */
/* Question categories                                                 */
/* ------------------------------------------------------------------ */

export type QuestionCategory =
  | "legal"
  | "salary"
  | "eeo"
  | "work_auth"
  | "cover_letter"
  | "resume"
  | "free_text"
  | "standard";

const LEGAL_RE =
  /\b(criminal|convicted|conviction|felony|misdemeanor|arrest|background check|security clearance|clearance level|top secret|ts sci|polygraph|lawsuit|litigation|non compete|noncompete|sanction)\b/;
const SALARY_RE =
  /\b(salary|compensation|pay expectation|expected pay|desired pay|rate expectation|ctc|remuneration)\b/;
const EEO_RE =
  /\b(gender|sex|race|ethnicity|ethnic|hispanic|latino|veteran|disability|disabled|sexual orientation|pronouns|transgender|lgbtq)\b/;
const WORK_AUTH_RE =
  /\b(authori[sz]ed|authori[sz]ation|sponsorship|sponsor|visa|work permit|right to work|citizen)\b/;

export function categorize(label: string, field?: Pick<FieldDescriptor, "type" | "hint">): QuestionCategory {
  const n = normalizeLabel(label);
  if (field?.hint === "resume" || (field?.type === "file" && /resume|cv/.test(n))) return "resume";
  if (field?.hint === "cover_letter" || /cover letter/.test(n)) return "cover_letter";
  if (LEGAL_RE.test(n)) return "legal";
  if (SALARY_RE.test(n)) return "salary";
  if (EEO_RE.test(n)) return "eeo";
  if (WORK_AUTH_RE.test(n)) return "work_auth";
  if (field?.type === "textarea") return "free_text";
  return "standard";
}

/** Categories the agent must never answer on its own (section 2: legal / criminal / clearance). */
export function isNeverAutoCategory(cat: QuestionCategory): boolean {
  return cat === "legal";
}

/* ------------------------------------------------------------------ */
/* Profile standard fields                                             */
/* ------------------------------------------------------------------ */

type ProfileKey =
  | "first_name"
  | "last_name"
  | "full_name"
  | "email"
  | "phone"
  | "location"
  | "city"
  | "country"
  | "linkedin"
  | "github"
  | "portfolio"
  | "current_company"
  | "current_title"
  | "school"
  | "degree";

const PROFILE_PATTERNS: Array<[ProfileKey, RegExp, string[]]> = [
  ["first_name", /^(first|given|preferred first|legal first) name$|^first$|^firstname$/, ["given-name"]],
  ["last_name", /^(last|family|sur|legal last) ?name$|^surname$|^lastname$/, ["family-name"]],
  ["full_name", /^(full |legal )?name$|^full legal name$|^(candidate|applicant|your) name$/, ["name"]],
  ["email", /^e ?mail( address)?$|^email id$/, ["email"]],
  [
    "phone",
    /^(phone|mobile|cell|telephone)( number| phone| no)?$|^contact number$/,
    ["tel", "tel-national"],
  ],
  // Any label mentioning "location" (word-boundary excludes "relocate"), plus common variants.
  [
    "location",
    /\blocation\b|^(currently )?located$|^based$|^city( and)? country$|^address$/,
    ["address-level2"],
  ],
  ["city", /^(current |present )?city$/, []],
  ["country", /^country( of residence)?$/, ["country", "country-name"]],
  ["linkedin", /linkedin/, []],
  ["github", /github/, []],
  [
    "portfolio",
    /^(portfolio|website|personal website|personal site|blog)( url| link)?$|^other website$/,
    ["url"],
  ],
  [
    "current_company",
    /\b(current|present) (company|employer|organi[sz]ation)\b|^(company|employer|organi[sz]ation)( name)?$|^current employer$|currently (work|employed)/,
    ["organization"],
  ],
  [
    "current_title",
    /\b(current|present) (job )?(title|role|position|designation)\b|^(job )?title$|^designation$|^current (role|position|designation)$/,
    ["organization-title"],
  ],
  ["school", /^(school|university|college)( name)?$/, []],
  ["degree", /^degree$/, []],
];

export function profileValue(profile: ProfileData, key: ProfileKey): string {
  const c = profile.contact;
  const current = profile.experience.find((e) => e.current) ?? profile.experience[0];
  switch (key) {
    case "first_name":
      return c.first_name;
    case "last_name":
      return c.last_name;
    case "full_name":
      return `${c.first_name} ${c.last_name}`.trim();
    case "email":
      return c.email;
    case "phone":
      return c.phone;
    case "location":
      return c.location || [c.city, c.country].filter(Boolean).join(", ");
    case "city":
      return c.city;
    case "country":
      return c.country;
    case "linkedin":
      return profile.links.linkedin;
    case "github":
      return profile.links.github;
    case "portfolio":
      return profile.links.portfolio;
    case "current_company":
      return current?.company ?? "";
    case "current_title":
      return current?.title ?? "";
    case "school":
      return profile.education[0]?.school ?? "";
    case "degree":
      return profile.education[0]?.degree ?? "";
  }
}

/** Exact match of a field to a profile key via adapter hint, autocomplete attribute or label pattern. */
export function matchProfileField(
  field: FieldDescriptor,
  profile: ProfileData,
): { key: ProfileKey; value: string } | null {
  const label = normalizeLabel(field.label);
  const name = normalizeLabel(field.name ?? "");
  for (const [key, re, autocompletes] of PROFILE_PATTERNS) {
    const hit =
      field.hint === key ||
      (field.autocomplete && autocompletes.includes(field.autocomplete)) ||
      re.test(label) ||
      (name && re.test(name.replace(/_/g, " ")));
    if (hit) {
      const value = profileValue(profile, key);
      if (value) return { key, value };
      return null;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Answer bank alias matching (F1.2, F5.3)                             */
/* ------------------------------------------------------------------ */

export interface BankEntryLike {
  id: string;
  canonical_question: string;
  aliases: string[];
}

export interface BankMatch<T extends BankEntryLike> {
  entry: T;
  confidence: number;
  exact: boolean;
}

/**
 * Match a question to the answer bank. Exact (normalized) match on the canonical question or any
 * alias gives confidence 1. Otherwise token overlap ≥ 0.75 gives a fuzzy match scaled to 0.7–0.9.
 */
export function matchAnswerBank<T extends BankEntryLike>(label: string, bank: T[]): BankMatch<T> | null {
  const n = normalizeLabel(label);
  if (!n) return null;
  let best: BankMatch<T> | null = null;
  for (const entry of bank) {
    const candidates = [entry.canonical_question, ...entry.aliases];
    for (const c of candidates) {
      const nc = normalizeLabel(c);
      if (!nc) continue;
      if (nc === n) return { entry, confidence: 1, exact: true };
      const sim = similarity(n, nc);
      if (sim >= 0.75 && (!best || sim > best.confidence)) {
        best = { entry, confidence: 0.7 + (sim - 0.75) * 0.8, exact: false };
      }
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Option coercion                                                     */
/* ------------------------------------------------------------------ */

const YES = ["yes", "y", "true", "i am", "i do", "i will", "i have"];
const NO = ["no", "n", "false", "i am not", "i do not", "i will not", "i have not"];

/** Coerce a free value into exactly one of the given options (section 10: choice fields). */
export function coerceToOption(value: string, options: string[]): string | null {
  if (!options.length) return value;
  const v = value.trim().toLowerCase();
  const exact = options.find((o) => o.trim().toLowerCase() === v);
  if (exact) return exact;
  const isYes = YES.includes(v) || v.startsWith("yes");
  const isNo = NO.includes(v) || v.startsWith("no");
  if (isYes || isNo) {
    const opt = options.find((o) => {
      const lo = o.trim().toLowerCase();
      return isYes ? lo === "yes" || lo.startsWith("yes") : lo === "no" || lo.startsWith("no");
    });
    if (opt) return opt;
  }
  const decline = /prefer not|decline|do not wish|don.t wish|choose not/;
  if (decline.test(v)) {
    const opt = options.find((o) => decline.test(o.toLowerCase()));
    if (opt) return opt;
  }
  const contains = options.filter((o) => {
    const lo = o.toLowerCase();
    return lo.includes(v) || (v.length > 3 && v.includes(lo));
  });
  if (contains.length === 1) return contains[0]!;
  return null;
}
