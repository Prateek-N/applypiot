/* Seed the answer bank and singleton rows. Run: pnpm db:seed (after db:migrate). */
import { config } from "dotenv";

config({ path: ".env.local" });
config();

const { db } = await import("../lib/db/client");
const { answerBank } = await import("../lib/db/schema");
const { SEED_ANSWERS } = await import("../lib/seed-answers");
const { getPreferences, getProfile, getSettings } = await import("../lib/data");

await getProfile();
await getPreferences();
await getSettings();

let inserted = 0;
for (const s of SEED_ANSWERS) {
  const res = await db
    .insert(answerBank)
    .values({
      canonical_question: s.q,
      aliases: s.aliases,
      answer_type: s.type,
      sensitive: Boolean(s.sensitive),
      source: "seed",
    })
    .onConflictDoNothing()
    .returning({ id: answerBank.id });
  inserted += res.length;
}
console.log(`Seeded ${inserted} answer bank entries (${SEED_ANSWERS.length} total in seed list).`);
