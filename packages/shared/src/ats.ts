import type { AtsType } from "./constants";

const RULES: Array<[RegExp, AtsType]> = [
  [/(^|\.)greenhouse\.io$|boards\.greenhouse|job-boards\.greenhouse/, "greenhouse"],
  [/(^|\.)lever\.co$/, "lever"],
  [/(^|\.)ashbyhq\.com$/, "ashby"],
  [/myworkdayjobs\.com$|(^|\.)workday\.com$|myworkdaysite\.com$/, "workday"],
  [/(^|\.)icims\.com$/, "icims"],
  [/smartrecruiters\.com$/, "smartrecruiters"],
  [/(^|\.)linkedin\.com$/, "linkedin"],
  [/(^|\.)indeed\.com$|indeedapply/, "indeed"],
  [/(^|\.)glassdoor\./, "glassdoor"],
  [/(^|\.)ziprecruiter\.com$/, "ziprecruiter"],
];

/** Detect the ATS from an apply URL (F4.3). */
export function detectAts(url: string | null | undefined): AtsType {
  if (!url) return "other";
  if (/^mailto:/i.test(url)) return "email";
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  for (const [re, ats] of RULES) if (re.test(host)) return ats;
  // Greenhouse-embedded boards on company domains use ?gh_jid=
  if (/[?&]gh_jid=/.test(url)) return "greenhouse";
  return "other";
}
