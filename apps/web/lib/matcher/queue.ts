import { type AtsType, AUTO_SUBMIT_ATS, PER_COMPANY_LIMIT, type Queue } from "@applypilot/shared";

export interface QueueInput {
  ats_type: AtsType;
  score: number;
  scam_flag: boolean;
  min_score: number;
  daily_cap: number;
  auto_queued_today: number;
  company_applications_30d: number;
}

export interface QueueDecision {
  queue: Queue;
  status: "queued" | "found";
  reason: string | null;
}

/** How far below min_score a job still counts as a "good match" for the review queue. */
export const REVIEW_MARGIN = 10;

/** Queueing (section 3.3 step 3). Pure so it is unit-tested. */
export function decideQueue(i: QueueInput): QueueDecision {
  if (i.score < i.min_score - REVIEW_MARGIN) return { queue: "none", status: "found", reason: null };

  const reviewReasons: string[] = [];
  if (i.score < i.min_score) reviewReasons.push(`Score ${i.score} below auto threshold ${i.min_score}`);
  if (i.scam_flag) reviewReasons.push("Flagged as possible scam");
  if (!AUTO_SUBMIT_ATS.includes(i.ats_type)) reviewReasons.push(`${i.ats_type} is assisted-apply only`);
  if (i.company_applications_30d >= PER_COMPANY_LIMIT) {
    reviewReasons.push(`Already ${i.company_applications_30d} applications to this company in 30 days`);
  }
  if (reviewReasons.length === 0 && i.auto_queued_today >= i.daily_cap) {
    reviewReasons.push(`Daily cap of ${i.daily_cap} reached`);
  }
  if (reviewReasons.length) return { queue: "review", status: "queued", reason: reviewReasons.join("; ") };
  return { queue: "auto", status: "queued", reason: null };
}
