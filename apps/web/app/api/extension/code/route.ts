import { json, requireUser, route } from "@/lib/api";
import { pairingCode, sha256 } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { pairingCodes } from "@/lib/db/schema";

/** Dashboard: create a one-time pairing code, valid for 10 minutes (section 3.1 step 7). */
export const POST = route(async () => {
  await requireUser();
  const code = pairingCode(8);
  const expires = new Date(Date.now() + 10 * 60_000);
  await db.insert(pairingCodes).values({ code_hash: sha256(code), expires_at: expires });
  return json({ code, expires_at: expires.toISOString() });
});
