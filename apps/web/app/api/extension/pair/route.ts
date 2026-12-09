import { PairRequestSchema } from "@applypilot/shared";
import { and, eq, gt } from "drizzle-orm";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { randomToken, sha256 } from "@/lib/crypto";
import { db } from "@/lib/db/client";
import { extensionTokens, pairingCodes } from "@/lib/db/schema";

/** Extension: exchange a one-time code for a long-lived token (stored hashed; revocable). */
export const POST = route(async (req: Request) => {
  const { code } = await parseBody(req, PairRequestSchema);
  const hash = sha256(code.trim().toUpperCase());
  // Mark used atomically so a code can only be redeemed once.
  const [used] = await db
    .update(pairingCodes)
    .set({ used: true })
    .where(
      and(
        eq(pairingCodes.code_hash, hash),
        eq(pairingCodes.used, false),
        gt(pairingCodes.expires_at, new Date()),
      ),
    )
    .returning({ id: pairingCodes.id });
  if (!used) throw new HttpError(400, "Invalid or expired code");
  const token = randomToken(32);
  await db.insert(extensionTokens).values({
    token_hash: sha256(token),
    label: req.headers.get("user-agent")?.slice(0, 120) ?? "Chrome",
    last_seen: new Date(),
  });
  return json({ token });
});
