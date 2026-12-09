import { EMPTY_PROFILE, type EventType, ProfileDataSchema } from "@applypilot/shared";
import { asc } from "drizzle-orm";
import { decrypt, encrypt } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import {
  type AnswerBankEntry,
  type AutomationSettings,
  answerBank,
  automationSettings,
  events,
  type Preferences,
  type ProfileRow,
  preferences,
  profile,
} from "@/lib/db/schema";

/* Singletons: one row each, created on first read. */

export async function getProfile(): Promise<ProfileRow> {
  const [row] = await db.select().from(profile).limit(1);
  if (row) return { ...row, data: ProfileDataSchema.parse(row.data ?? EMPTY_PROFILE) };
  const [created] = await db.insert(profile).values({ data: EMPTY_PROFILE }).returning();
  return created!;
}

export async function getPreferences(): Promise<Preferences> {
  const [row] = await db.select().from(preferences).limit(1);
  if (row) return row;
  const [created] = await db.insert(preferences).values({}).returning();
  return created!;
}

export async function getSettings(): Promise<AutomationSettings> {
  const [row] = await db.select().from(automationSettings).limit(1);
  if (row) return row;
  const [created] = await db.insert(automationSettings).values({}).returning();
  return created!;
}

/* Answer bank: sensitive answers are encrypted at rest (section 11). */

export type BankEntry = Omit<AnswerBankEntry, "answer"> & { answer: string };

export function decodeEntry(row: AnswerBankEntry): BankEntry {
  let answer = row.answer;
  try {
    answer = decrypt(row.answer);
  } catch {
    answer = "";
  }
  return { ...row, answer };
}

export function encodeAnswer(answer: string, sensitive: boolean): string {
  return sensitive && answer ? encrypt(answer) : answer;
}

export async function getAnswerBank(): Promise<BankEntry[]> {
  const rows = await db.select().from(answerBank).orderBy(asc(answerBank.canonical_question));
  return rows.map(decodeEntry);
}

export async function logEvent(type: EventType, jobId: string | null, payload: Record<string, unknown> = {}) {
  await db.insert(events).values({ type, job_id: jobId, payload });
}
