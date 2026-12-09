export interface ScoutedJob {
  source: string;
  external_id: string;
  company: string;
  title: string;
  location: string | null;
  remote: boolean | null;
  salary_min: number | null;
  salary_max: number | null;
  description: string;
  apply_url: string;
  posted_at: Date | null;
  company_website?: string | null;
}

export async function fetchJson<T>(url: string, init?: RequestInit, timeoutMs = 20_000): Promise<T | null> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      signal: ctrl.signal,
      headers: {
        accept: "application/json",
        "user-agent": "ApplyPilot/1.0 (personal job search)",
        ...init?.headers,
      },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(t);
  }
}

export function guessRemote(location: string | null | undefined): boolean | null {
  if (!location) return null;
  return /remote|anywhere|distributed/i.test(location) ? true : null;
}
