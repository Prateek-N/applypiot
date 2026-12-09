import type { WatchlistEntry } from "@/lib/db/schema";
import { scoutAshby } from "./ashby";
import { scoutGreenhouse } from "./greenhouse";
import { scoutLever } from "./lever";
import type { ScoutedJob } from "./types";

export { scoutJSearch } from "./jsearch";
export type { ScoutedJob } from "./types";

export function scoutBoard(entry: WatchlistEntry): Promise<ScoutedJob[] | null> {
  switch (entry.ats) {
    case "greenhouse":
      return scoutGreenhouse(entry.slug, entry.company);
    case "lever":
      return scoutLever(entry.slug, entry.company);
    case "ashby":
      return scoutAshby(entry.slug, entry.company);
  }
}

function slugCandidates(company: string): string[] {
  const base = company
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|co|gmbh|plc)\b\.?/g, "")
    .trim();
  const dashed = base.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const joined = base.replace(/[^a-z0-9]+/g, "");
  return [...new Set([joined, dashed].filter(Boolean))];
}

/** Auto-discover a company's Greenhouse, Lever or Ashby board slug from its name (F3.5). */
export async function discoverBoard(company: string): Promise<WatchlistEntry | null> {
  for (const slug of slugCandidates(company)) {
    for (const ats of ["greenhouse", "lever", "ashby"] as const) {
      try {
        const jobs = await scoutBoard({ company, ats, slug });
        if (jobs) return { company, ats, slug };
      } catch {
        // try next
      }
    }
  }
  return null;
}
