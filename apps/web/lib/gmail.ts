import type { JobStatus } from "@applypilot/shared";
import { eq, ilike, inArray, or } from "drizzle-orm";
import { google } from "googleapis";
import { decrypt, encrypt, hmac, safeEqual } from "@/lib/crypto";
import { logEvent } from "@/lib/data";
import { db } from "@/lib/db/client";
import { emailMessages, integrations, jobs } from "@/lib/db/schema";
import { appUrl } from "@/lib/env";
import { llm } from "@/lib/llm/llm";
import { EMAIL_CLASS_SYSTEM } from "@/lib/llm/prompts";
import { LlmEmailClassSchema } from "@/lib/llm/schemas";

/** Section 2: gmail.readonly for status emails, gmail.compose for drafts only. */
export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "openid",
  "email",
];

function oauthClient() {
  return new google.auth.OAuth2(
    process.env.AUTH_GOOGLE_ID,
    process.env.AUTH_GOOGLE_SECRET,
    `${appUrl()}/api/gmail/callback`,
  );
}

export function gmailAuthUrl(): string {
  const ts = String(Date.now());
  return oauthClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GMAIL_SCOPES,
    state: `${ts}.${hmac(`gmail:${ts}`)}`,
    login_hint: process.env.ALLOWED_EMAIL,
  });
}

export function verifyGmailState(state: string | null): boolean {
  if (!state) return false;
  const [ts, sig] = state.split(".");
  if (!ts || !sig || Date.now() - Number(ts) > 15 * 60_000) return false;
  return safeEqual(sig, hmac(`gmail:${ts}`));
}

export async function exchangeGmailCode(code: string) {
  const client = oauthClient();
  const { tokens } = await client.getToken(code);
  if (!tokens.refresh_token) throw new Error("Google returned no refresh token; revoke access and try again");
  client.setCredentials(tokens);
  const me = await google.gmail({ version: "v1", auth: client }).users.getProfile({ userId: "me" });
  const email = me.data.emailAddress ?? null;
  const allowed = process.env.ALLOWED_EMAIL?.toLowerCase();
  if (!email || email.toLowerCase() !== allowed)
    throw new Error("Gmail account does not match ALLOWED_EMAIL");
  const values = {
    provider: "gmail",
    account_email: email,
    refresh_token_enc: encrypt(tokens.refresh_token),
    scopes: (tokens.scope ?? "").split(" ").filter(Boolean),
  };
  await db
    .insert(integrations)
    .values(values)
    .onConflictDoUpdate({ target: integrations.provider, set: values });
}

async function authedGmail() {
  const [row] = await db.select().from(integrations).where(eq(integrations.provider, "gmail")).limit(1);
  if (!row) return null;
  const client = oauthClient();
  client.setCredentials({ refresh_token: decrypt(row.refresh_token_enc) });
  return { gmail: google.gmail({ version: "v1", auth: client }), row };
}

export async function gmailConnected(): Promise<{ email: string | null; last_sync_at: Date | null } | null> {
  const [row] = await db.select().from(integrations).where(eq(integrations.provider, "gmail")).limit(1);
  return row ? { email: row.account_email, last_sync_at: row.last_sync_at } : null;
}

const STATUS_BY_CLASS: Partial<Record<string, JobStatus>> = {
  rejection: "rejected",
  interview: "interview",
  assessment: "interview",
  offer: "offer",
};
const STATUS_ORDER: JobStatus[] = ["found", "queued", "applying", "applied", "viewed", "interview", "offer"];

function header(headers: Array<{ name?: string | null; value?: string | null }> | undefined, name: string) {
  return headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
}

/** Hourly sync of the last day's mail (F8.1) and classification + status update (F8.2). */
export async function syncGmail(): Promise<{ checked: number; classified: number; updated: number }> {
  const authed = await authedGmail();
  if (!authed) return { checked: 0, classified: 0, updated: 0 };
  const { gmail, row } = authed;
  const list = await gmail.users.messages.list({ userId: "me", q: "newer_than:1d -from:me", maxResults: 50 });
  const ids = (list.data.messages ?? []).map((m) => m.id!).filter(Boolean);
  if (!ids.length) return { checked: 0, classified: 0, updated: 0 };

  const seen = await db
    .select({ id: emailMessages.gmail_id })
    .from(emailMessages)
    .where(inArray(emailMessages.gmail_id, ids));
  const seenSet = new Set(seen.map((s) => s.id));
  const applied = await db
    .select({ id: jobs.id, company: jobs.company, status: jobs.status })
    .from(jobs)
    .where(inArray(jobs.status, ["applied", "viewed", "interview", "applying", "queued"]));

  let classified = 0;
  let updated = 0;
  for (const id of ids) {
    if (seenSet.has(id)) continue;
    const msg = await gmail.users.messages.get({
      userId: "me",
      id,
      format: "metadata",
      metadataHeaders: ["From", "Subject", "Date"],
    });
    const from = header(msg.data.payload?.headers ?? undefined, "From");
    const subject = header(msg.data.payload?.headers ?? undefined, "Subject");
    const snippet = (msg.data.snippet ?? "").slice(0, 1000);
    const domain = (from.match(/@([a-z0-9.-]+)/i)?.[1] ?? "").toLowerCase();

    // Cheap pre-filter: only classify mail that looks job-related or comes from a company I applied to.
    const companyHit = applied.find((j) => {
      const c = j.company.toLowerCase().replace(/[^a-z0-9]/g, "");
      return (
        c.length > 2 &&
        (domain.replace(/[^a-z0-9]/g, "").includes(c) ||
          subject.toLowerCase().includes(j.company.toLowerCase()))
      );
    });
    const jobish =
      /application|interview|candidate|position|role|recruit|hiring|offer|assessment|greenhouse|lever|ashby|workday/i.test(
        `${subject} ${snippet} ${domain}`,
      );
    if (!companyHit && !jobish) {
      await db
        .insert(emailMessages)
        .values({ gmail_id: id, from, subject, classified_as: "skipped" })
        .onConflictDoNothing();
      continue;
    }

    const cls = await llm({
      name: "email_class",
      tier: "fast",
      system: EMAIL_CLASS_SYSTEM,
      prompt: `<email>\nFrom: ${from}\nSubject: ${subject}\n\n${snippet}\n</email>`,
      schema: LlmEmailClassSchema,
      maxTokens: 800,
    });
    classified++;
    let job = companyHit;
    if (!job && cls.company) {
      const [m] = await db
        .select({ id: jobs.id, company: jobs.company, status: jobs.status })
        .from(jobs)
        .where(or(ilike(jobs.company, cls.company), ilike(jobs.company, `${cls.company}%`)))
        .limit(1);
      job = m;
    }
    await db
      .insert(emailMessages)
      .values({
        gmail_id: id,
        from,
        subject,
        received_at: msg.data.internalDate ? new Date(Number(msg.data.internalDate)) : null,
        classified_as: cls.class,
        confidence: cls.confidence,
        suspicious: cls.suspicious,
        job_id: job?.id ?? null,
      })
      .onConflictDoNothing();
    if (!job) continue;
    await logEvent("email_received", job.id, {
      class: cls.class,
      subject,
      suspicious: cls.suspicious,
      suspicious_reason: cls.suspicious_reason,
    });
    let next = STATUS_BY_CLASS[cls.class];
    if (cls.class === "received" && STATUS_ORDER.indexOf(job.status) < STATUS_ORDER.indexOf("applied"))
      next = "applied";
    const forward =
      next && (next === "rejected" || STATUS_ORDER.indexOf(next) > STATUS_ORDER.indexOf(job.status));
    if (next && forward && cls.confidence >= 0.7) {
      await db.update(jobs).set({ status: next }).where(eq(jobs.id, job.id));
      await logEvent("status_changed", job.id, { from: job.status, to: next, by: "gmail" });
      updated++;
    }
  }
  await db.update(integrations).set({ last_sync_at: new Date() }).where(eq(integrations.id, row.id));
  return { checked: ids.length, classified, updated };
}

function b64url(s: string) {
  return Buffer.from(s, "utf8").toString("base64url");
}

/** Save a draft (never sends) — gmail.compose scope (F8.4, digest fallback). */
export async function createGmailDraft(to: string, subject: string, body: string): Promise<string | null> {
  const authed = await authedGmail();
  if (!authed) return null;
  const raw = b64url(
    [
      `To: ${to}`,
      `Subject: ${subject}`,
      "Content-Type: text/plain; charset=UTF-8",
      "MIME-Version: 1.0",
      "",
      body,
    ].join("\r\n"),
  );
  const res = await authed.gmail.users.drafts.create({ userId: "me", requestBody: { message: { raw } } });
  return res.data.id ?? null;
}
