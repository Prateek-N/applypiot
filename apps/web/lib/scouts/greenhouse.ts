import { htmlToPlain } from "@/lib/text";
import { fetchJson, guessRemote, type ScoutedJob } from "./types";

interface GhJob {
  id: number;
  title: string;
  absolute_url: string;
  updated_at?: string;
  first_published?: string;
  location?: { name?: string };
  content?: string;
  company_name?: string;
}

export async function scoutGreenhouse(slug: string, company: string): Promise<ScoutedJob[] | null> {
  const data = await fetchJson<{ jobs: GhJob[] }>(
    `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs?content=true`,
  );
  if (!data) return null;
  return data.jobs.map((j) => ({
    source: "greenhouse",
    external_id: `gh:${slug}:${j.id}`,
    company: j.company_name || company,
    title: j.title,
    location: j.location?.name ?? null,
    remote: guessRemote(j.location?.name),
    salary_min: null,
    salary_max: null,
    description: htmlToPlain(j.content),
    apply_url: j.absolute_url,
    posted_at: j.first_published ? new Date(j.first_published) : j.updated_at ? new Date(j.updated_at) : null,
  }));
}
