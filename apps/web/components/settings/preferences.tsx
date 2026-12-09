"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, CardTitle, Input, Label, Textarea } from "@/components/ui";
import { api } from "@/lib/utils";

interface Prefs {
  titles: string[];
  seniority: string[];
  locations: string[];
  remote_ok: boolean;
  min_salary: number | null;
  include_companies: string[];
  exclude_companies: string[];
  exclude_keywords: string[];
  watchlist: Array<{ company: string; ats: "greenhouse" | "lever" | "ashby"; slug: string }>;
  jsearch_queries: string[];
  jsearch_country: string;
}

const lines = (s: string) =>
  s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

function parseWatchlist(s: string): { list: Prefs["watchlist"]; bad: string[] } {
  const list: Prefs["watchlist"] = [];
  const bad: string[] = [];
  for (const line of lines(s)) {
    const [company, ats, slug] = line.split(",").map((x) => x.trim());
    if (company && slug && (ats === "greenhouse" || ats === "lever" || ats === "ashby"))
      list.push({ company, ats, slug });
    else bad.push(line);
  }
  return { list, bad };
}

/** Search preferences (section 3.1 step 5) and the 50–200 company watchlist (F3.1). */
export function PreferencesPanel({ initial }: { initial: Prefs }) {
  const router = useRouter();
  const [v, setV] = useState({
    titles: initial.titles.join("\n"),
    seniority: initial.seniority.join("\n"),
    locations: initial.locations.join("\n"),
    remote_ok: initial.remote_ok,
    min_salary: initial.min_salary?.toString() ?? "",
    include_companies: initial.include_companies.join("\n"),
    exclude_companies: initial.exclude_companies.join("\n"),
    exclude_keywords: initial.exclude_keywords.join("\n"),
    watchlist: initial.watchlist.map((w) => `${w.company}, ${w.ats}, ${w.slug}`).join("\n"),
    jsearch_queries: initial.jsearch_queries.join("\n"),
    jsearch_country: initial.jsearch_country,
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [discover, setDiscover] = useState("");
  const [discovering, setDiscovering] = useState(false);

  async function save() {
    const { list, bad } = parseWatchlist(v.watchlist);
    if (bad.length) {
      setMsg(
        `Fix watchlist lines (format "Company, greenhouse|lever|ashby, slug"): ${bad.slice(0, 3).join("; ")}`,
      );
      return;
    }
    try {
      await api("/api/preferences", {
        method: "PUT",
        json: {
          titles: lines(v.titles),
          seniority: lines(v.seniority),
          locations: lines(v.locations),
          remote_ok: v.remote_ok,
          min_salary: v.min_salary ? Number(v.min_salary) : null,
          include_companies: lines(v.include_companies),
          exclude_companies: lines(v.exclude_companies),
          exclude_keywords: lines(v.exclude_keywords),
          watchlist: list,
          jsearch_queries: lines(v.jsearch_queries),
          jsearch_country: v.jsearch_country,
        },
      });
      setMsg(`Saved. Watchlist: ${list.length} companies.`);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  async function runDiscover() {
    const companies = lines(discover).slice(0, 25);
    if (!companies.length) return;
    setDiscovering(true);
    try {
      const res = await api<Array<{ company: string; board: { ats: string; slug: string } | null }>>(
        "/api/watchlist/discover",
        { method: "POST", json: { companies } },
      );
      const found = res.filter((r) => r.board).map((r) => `${r.company}, ${r.board!.ats}, ${r.board!.slug}`);
      const missing = res.filter((r) => !r.board).map((r) => r.company);
      setV((cur) => ({ ...cur, watchlist: [cur.watchlist, ...found].filter(Boolean).join("\n") }));
      setDiscover(missing.join("\n"));
      setMsg(
        `Found ${found.length}. ${missing.length ? `Not found (left in the box): ${missing.length}.` : ""} Remember to Save.`,
      );
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setDiscovering(false);
    }
  }

  const area = (key: keyof typeof v, label: string, hint?: string, rows = 4) => (
    <div>
      <Label htmlFor={key}>{label}</Label>
      {hint ? <p className="mb-1 text-xs text-muted-foreground">{hint}</p> : null}
      <Textarea
        id={key}
        rows={rows}
        value={String(v[key])}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
      />
    </div>
  );

  return (
    <div className="space-y-4">
      <Card className="grid gap-4 md:grid-cols-2">
        {area(
          "titles",
          "Titles",
          "One per line. A job passes if every word of any line appears in its title.",
        )}
        {area("seniority", "Seniority", "e.g. senior, staff — used by the AI scorer")}
        {area("locations", "Locations", "One per line, matched against the job location")}
        <div className="space-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={v.remote_ok}
              onChange={(e) => setV({ ...v, remote_ok: e.target.checked })}
            />
            Remote is OK
          </label>
          <div>
            <Label htmlFor="min_salary">Minimum salary (when posted)</Label>
            <Input
              id="min_salary"
              inputMode="numeric"
              value={v.min_salary}
              onChange={(e) => setV({ ...v, min_salary: e.target.value })}
            />
          </div>
        </div>
        {area("include_companies", "Companies to favour", "Get a +5 score boost")}
        {area("exclude_companies", "Companies to exclude")}
        {area("exclude_keywords", "Keywords to avoid", "Matched in title and description")}
        <div className="space-y-3">
          {area(
            "jsearch_queries",
            "Aggregator searches (JSearch)",
            'e.g. "senior backend engineer remote"',
            3,
          )}
          <div>
            <Label htmlFor="jsearch_country">Aggregator country code</Label>
            <Input
              id="jsearch_country"
              value={v.jsearch_country}
              onChange={(e) => setV({ ...v, jsearch_country: e.target.value })}
              className="max-w-24"
            />
          </div>
        </div>
      </Card>
      <Card>
        <CardTitle>Watchlist</CardTitle>
        <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
          {area("watchlist", "Company, ATS, slug — one per line", "e.g. Stripe, greenhouse, stripe", 14)}
          <div>
            <Label htmlFor="discover">Find board slugs by company name</Label>
            <Textarea
              id="discover"
              rows={10}
              value={discover}
              onChange={(e) => setDiscover(e.target.value)}
              placeholder="One company per line (max 25)"
            />
            <Button size="sm" variant="outline" className="mt-2" onClick={runDiscover} disabled={discovering}>
              {discovering ? "Searching…" : "Discover"}
            </Button>
          </div>
        </div>
      </Card>
      <div className="flex items-center gap-3">
        <Button onClick={save}>Save preferences</Button>
        {msg ? <span className="text-sm text-muted-foreground">{msg}</span> : null}
      </div>
    </div>
  );
}
