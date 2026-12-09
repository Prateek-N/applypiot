import { desc } from "drizzle-orm";
import { json, requireUser, route } from "@/lib/api";
import { db } from "@/lib/db/client";
import { extensionTokens } from "@/lib/db/schema";

export const GET = route(async () => {
  await requireUser();
  const rows = await db
    .select({
      id: extensionTokens.id,
      label: extensionTokens.label,
      created_at: extensionTokens.created_at,
      last_seen: extensionTokens.last_seen,
      revoked: extensionTokens.revoked,
    })
    .from(extensionTokens)
    .orderBy(desc(extensionTokens.created_at));
  return json(rows);
});
