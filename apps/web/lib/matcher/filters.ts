import { MAX_POSTING_AGE_DAYS, normalizeKeyPart } from "@applypilot/shared";

export interface FilterPrefs {
  titles: string[];
  locations: string[];
  remote_ok: boolean;
  min_salary: number | null;
  exclude_companies: string[];
  exclude_keywords: string[];
}

export interface FilterJob {
  company: string;
  title: string;
  location: string | null;
  remote: boolean | null;
  salary_min: number | null;
  salary_max: number | null;
  description: string | null;
  posted_at: Date | null;
}

const contains = (hay: string, needle: string) => hay.toLowerCase().includes(needle.trim().toLowerCase());

/** Hard filters run before any AI scoring (F4.1). Returns null if the job passes, else the reason. */
export function hardFilter(job: FilterJob, prefs: FilterPrefs, now = new Date()): string | null {
  const company = normalizeKeyPart(job.company);
  if (prefs.exclude_companies.some((c) => normalizeKeyPart(c) === company)) return "Excluded company";

  if (prefs.titles.length) {
    const ok = prefs.titles.some((t) => {
      const words = t.toLowerCase().split(/\s+/).filter(Boolean);
      return words.length > 0 && words.every((w) => job.title.toLowerCase().includes(w));
    });
    if (!ok) return "Title does not match";
  }

  const text = `${job.title}\n${job.description ?? ""}`;
  const kw = prefs.exclude_keywords.find((k) => k.trim() && contains(text, k));
  if (kw) return `Excluded keyword: ${kw}`;

  const isRemote = job.remote === true || /remote/i.test(job.location ?? "");
  const locationOk =
    (isRemote && prefs.remote_ok) ||
    prefs.locations.length === 0 ||
    prefs.locations.some((l) => job.location && contains(job.location, l));
  if (!locationOk) return "Location does not match";

  if (prefs.min_salary && job.salary_max && job.salary_max < prefs.min_salary) return "Salary below floor";

  if (job.posted_at) {
    const ageDays = (now.getTime() - job.posted_at.getTime()) / 86_400_000;
    if (ageDays > MAX_POSTING_AGE_DAYS) return "Posted more than 14 days ago";
  }
  return null;
}
