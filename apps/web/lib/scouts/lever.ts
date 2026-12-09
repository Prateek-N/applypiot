import { htmlToPlain } from "@/lib/text";
import { fetchJson, guessRemote, type ScoutedJob } from "./types";

interface LeverPosting {
  id: string;
  text: string;
  hostedUrl: string;
  applyUrl?: string;
  createdAt?: number;
  categories?: { location?: string; commitment?: string; team?: string; allLocations?: string[] };
  description?: string;
  descriptionPlain?: string;
  additionalPlain?: string;
  lists?: Array<{ text: string; content: string }>;
  workplaceType?: string;
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string };
}

export async function scoutLever(slug: string, company: string): Promise<ScoutedJob[] | null> {
  const data = await fetchJson<LeverPosting[]>(
    `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
  );
  if (!data || !Array.isArray(data)) return null;
  return data.map((p) => {
    const lists = (p.lists ?? []).map((l) => `${l.text}\n${htmlToPlain(l.content)}`).join("\n\n");
    const yearly = !p.salaryRange?.interval || /year|annual/i.test(p.salaryRange.interval);
    return {
      source: "lever",
      external_id: `lever:${slug}:${p.id}`,
      company,
      title: p.text,
      location: p.categories?.location ?? null,
      remote: p.workplaceType === "remote" ? true : guessRemote(p.categories?.location),
      salary_min: yearly ? (p.salaryRange?.min ?? null) : null,
      salary_max: yearly ? (p.salaryRange?.max ?? null) : null,
      description: [p.descriptionPlain ?? htmlToPlain(p.description), lists, p.additionalPlain ?? ""]
        .filter(Boolean)
        .join("\n\n")
        .slice(0, 30_000),
      apply_url: p.applyUrl ?? `${p.hostedUrl}/apply`,
      posted_at: p.createdAt ? new Date(p.createdAt) : null,
    };
  });
}
