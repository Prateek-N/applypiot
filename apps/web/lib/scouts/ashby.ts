import { htmlToPlain } from "@/lib/text";
import { fetchJson, guessRemote, type ScoutedJob } from "./types";

interface AshbyJob {
  id: string;
  title: string;
  location?: string;
  isRemote?: boolean;
  workplaceType?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  publishedAt?: string;
  jobUrl: string;
  applyUrl?: string;
  isListed?: boolean;
  compensation?: {
    summaryComponents?: Array<{
      compensationType?: string;
      interval?: string;
      minValue?: number;
      maxValue?: number;
    }>;
  };
}

export async function scoutAshby(slug: string, company: string): Promise<ScoutedJob[] | null> {
  const data = await fetchJson<{ jobs: AshbyJob[] }>(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`,
  );
  if (!data?.jobs) return null;
  return data.jobs
    .filter((j) => j.isListed !== false)
    .map((j) => {
      const salary = j.compensation?.summaryComponents?.find(
        (c) => c.compensationType === "Salary" && (!c.interval || /year/i.test(c.interval)),
      );
      return {
        source: "ashby",
        external_id: `ashby:${slug}:${j.id}`,
        company,
        title: j.title,
        location: j.location ?? null,
        remote: j.isRemote ?? (j.workplaceType === "Remote" ? true : guessRemote(j.location)),
        salary_min: salary?.minValue ?? null,
        salary_max: salary?.maxValue ?? null,
        description: j.descriptionPlain ?? htmlToPlain(j.descriptionHtml),
        apply_url: j.applyUrl ?? `${j.jobUrl}/application`,
        posted_at: j.publishedAt ? new Date(j.publishedAt) : null,
      };
    });
}
