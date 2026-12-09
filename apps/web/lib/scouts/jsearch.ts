import { detectAts } from "@applypilot/shared";
import { fetchJson, type ScoutedJob } from "./types";

interface JSearchJob {
  job_id: string;
  employer_name: string;
  employer_website?: string | null;
  job_title: string;
  job_apply_link: string;
  job_description?: string;
  job_city?: string | null;
  job_state?: string | null;
  job_country?: string | null;
  job_location?: string | null;
  job_is_remote?: boolean;
  job_posted_at_datetime_utc?: string | null;
  job_min_salary?: number | null;
  job_max_salary?: number | null;
  job_salary_period?: string | null;
  apply_options?: Array<{ publisher: string; apply_link: string; is_direct?: boolean }>;
}

/** Prefer a direct Greenhouse/Lever/Ashby link so the job can qualify for overnight apply. */
function bestApplyLink(j: JSearchJob): string {
  const options = j.apply_options ?? [];
  const direct = options.find((o) => ["greenhouse", "lever", "ashby"].includes(detectAts(o.apply_link)));
  if (direct) return direct.apply_link;
  const company = options.find((o) => o.is_direct);
  return company?.apply_link ?? j.job_apply_link;
}

/** JSearch (RapidAPI) aggregator: Google for Jobs across LinkedIn, Indeed, Glassdoor etc. (F3.2). */
export async function scoutJSearch(query: string, country = "us"): Promise<ScoutedJob[]> {
  const key = process.env.RAPIDAPI_KEY;
  if (!key) return [];
  const params = new URLSearchParams({ query, page: "1", num_pages: "1", date_posted: "week", country });
  const data = await fetchJson<{ data?: JSearchJob[] }>(`https://jsearch.p.rapidapi.com/search?${params}`, {
    headers: { "X-RapidAPI-Key": key, "X-RapidAPI-Host": "jsearch.p.rapidapi.com" },
  });
  return (data?.data ?? []).map((j) => {
    const yearly = !j.job_salary_period || /year/i.test(j.job_salary_period);
    return {
      source: "jsearch",
      external_id: `jsearch:${j.job_id}`,
      company: j.employer_name,
      title: j.job_title,
      location:
        j.job_location ?? ([j.job_city, j.job_state, j.job_country].filter(Boolean).join(", ") || null),
      remote: j.job_is_remote ?? null,
      salary_min: yearly ? (j.job_min_salary ?? null) : null,
      salary_max: yearly ? (j.job_max_salary ?? null) : null,
      description: (j.job_description ?? "").slice(0, 30_000),
      apply_url: bestApplyLink(j),
      posted_at: j.job_posted_at_datetime_utc ? new Date(j.job_posted_at_datetime_utc) : null,
      company_website: j.employer_website ?? null,
    };
  });
}
