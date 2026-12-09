import { and, eq, gte, sql } from "drizzle-orm";
import { Resend } from "resend";
import { db } from "@/lib/db/client";
import { applications, events, jobs } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { createGmailDraft } from "@/lib/gmail";

export async function buildDigest(now = new Date()) {
  const since = new Date(now.getTime() - 24 * 3_600_000);
  const count = async (q: Promise<Array<{ n: number }>>) => (await q)[0]?.n ?? 0;
  const applied = await count(
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(applications)
      .where(gte(applications.submitted_at, since)),
  );
  const auto = await count(
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(applications)
      .where(and(gte(applications.submitted_at, since), eq(applications.submitted_by, "auto"))),
  );
  const review = await count(
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(jobs)
      .where(and(eq(jobs.queue, "review"), eq(jobs.status, "queued"))),
  );
  const failed = await count(
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(events)
      .where(and(eq(events.type, "failed"), gte(events.created_at, since))),
  );
  const found = await count(
    db.select({ n: sql<number>`count(*)::int` }).from(jobs).where(gte(jobs.created_at, since)),
  );
  const subject = `ApplyPilot: applied ${applied}, queued ${review}, failed ${failed}`;
  const body = `Good morning.

Last 24 hours
- Found: ${found}
- Applied: ${applied} (${auto} overnight)
- Waiting in review queue: ${review}
- Failed: ${failed}

Review queue: ${appUrl()}/review
Dashboard: ${appUrl()}/
`;
  return { subject, body };
}

/** 7:00 am morning summary (F8.3) via Resend, or a Gmail draft to myself as fallback. */
export async function sendDigest(): Promise<{ via: "resend" | "gmail_draft" | "none" }> {
  const to = process.env.ALLOWED_EMAIL;
  if (!to) return { via: "none" };
  const { subject, body } = await buildDigest();
  if (process.env.RESEND_API_KEY) {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: process.env.DIGEST_FROM || "ApplyPilot <onboarding@resend.dev>",
      to,
      subject,
      text: body,
    });
    if (!error) return { via: "resend" };
    console.warn("[digest] resend failed", error.message);
  }
  const draft = await createGmailDraft(to, subject, body);
  return { via: draft ? "gmail_draft" : "none" };
}
