import { z } from "zod";
import { json, parseBody, requireUser, route } from "@/lib/api";
import { discoverBoard } from "@/lib/scouts";

export const maxDuration = 60;

/** Auto-discover Greenhouse / Lever / Ashby board slugs from company names (F3.5). */
export const POST = route(async (req: Request) => {
  await requireUser();
  const { companies } = await parseBody(
    req,
    z.object({ companies: z.array(z.string().min(1).max(100)).min(1).max(25) }),
  );
  const results = await Promise.all(
    companies.map(async (company) => ({ company, board: await discoverBoard(company).catch(() => null) })),
  );
  return json(results);
});
