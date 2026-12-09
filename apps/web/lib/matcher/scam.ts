import { type AtsType, detectAts } from "@applypilot/shared";

export interface ScamInput {
  description: string | null;
  apply_url: string;
  company_website?: string | null;
  source: string;
}

const PAYMENT_RE =
  /\b(pay|payment|fee|deposit|purchase)\b[^.]{0,60}\b(training|equipment|starter kit|registration|onboarding|background check|certification)\b|\bregistration fee\b|\bsend (us )?money\b|\bgift cards?\b|\bcheck deposit\b/i;
const CHAT_RE = /\b(telegram|whatsapp|signal app|wechat)\b/i;
const KNOWN_ATS: AtsType[] = ["greenhouse", "lever", "ashby", "workday", "icims", "smartrecruiters"];

/** Scam heuristics (F4.4). Flagged jobs never auto-apply. */
export function scamCheck(job: ScamInput): string[] {
  const reasons: string[] = [];
  const text = job.description ?? "";
  if (PAYMENT_RE.test(text)) reasons.push("Asks for payment");
  if (CHAT_RE.test(text) && /\b(contact|message|reach|interview|apply)\b/i.test(text)) {
    reasons.push("Telegram/WhatsApp contact");
  }
  const ats = detectAts(job.apply_url);
  if (job.source === "jsearch" && !job.company_website && !KNOWN_ATS.includes(ats)) {
    reasons.push("No company website");
  }
  return reasons;
}
