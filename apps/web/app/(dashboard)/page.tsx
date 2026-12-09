import Link from "next/link";
import { ApplicationsChart, type DayPoint } from "@/components/applications-chart";
import { Badge, Card, CardTitle, Stat } from "@/components/ui";
import { getSettings } from "@/lib/data";
import { db } from "@/lib/db/client";
import { cronState } from "@/lib/db/schema";
import { homeStats, suspiciousEmails } from "@/lib/queries";
import { autoSubmittedToday, windowOpen } from "@/lib/runner";
import { startOfLocalDay } from "@/lib/time";
import { fmtDate } from "@/lib/utils";

export default async function HomePage() {
  const settings = await getSettings();
  const now = new Date();
  const dayStart = startOfLocalDay(now, settings.timezone);
  const [stats, submittedToday, crons, scams] = await Promise.all([
    homeStats(dayStart),
    autoSubmittedToday(settings, now),
    db.select().from(cronState),
    suspiciousEmails(),
  ]);

  // Fill missing days so the chart always shows 30 bars.
  const byDay = new Map(stats.series.map((p) => [p.day, p]));
  const series: DayPoint[] = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(dayStart.getTime() - (29 - i) * 86_400_000).toISOString().slice(0, 10);
    const p = byDay.get(d);
    return { day: d, auto: p?.auto ?? 0, me: p?.me ?? 0 };
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-semibold">Today</h1>
        {settings.kill_switch ? <Badge tone="red">Kill switch on</Badge> : null}
        <Badge tone={settings.auto_submit ? "green" : "neutral"}>
          Auto-submit {settings.auto_submit ? "on" : "off"}
        </Badge>
        <Badge tone={windowOpen(settings, now) ? "violet" : "neutral"}>
          Window {settings.window_start}–{settings.window_end} {settings.timezone}
        </Badge>
        <Badge>
          Overnight cap {submittedToday}/{settings.daily_cap}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Found" value={stats.found} hint="today" />
        <Stat label="Queued" value={stats.queued} hint={`${stats.review} need review`} />
        <Stat label="Applied" value={stats.applied} hint="today" />
        <Stat label="Failed" value={stats.failed} hint="today" />
        <Stat label="Interviews" value={stats.interviews} hint="active" />
        <Card className="flex flex-col justify-center p-3">
          <Link href="/review" className="text-sm font-medium text-primary hover:underline">
            Open review queue →
          </Link>
        </Card>
      </div>

      {scams.length ? (
        <Card className="border-red-300">
          <CardTitle className="text-red-700">Suspicious replies</CardTitle>
          <p className="mb-2 text-sm text-muted-foreground">
            These emails ask for ID documents, bank details, payment or an app download. Real employers rarely
            do.
          </p>
          <ul className="space-y-1 text-sm">
            {scams.map((m) => (
              <li key={m.id}>
                <span className="font-medium">{m.subject}</span> — {m.from}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card>
        <CardTitle>Applications, last 30 days</CardTitle>
        <ApplicationsChart data={series} />
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardTitle>Pipeline</CardTitle>
          <ul className="grid grid-cols-2 gap-1 text-sm">
            {stats.funnel
              .sort((a, b) => b.n - a.n)
              .map((f) => (
                <li key={f.status} className="flex justify-between border-b border-border py-1">
                  <Link href={`/jobs?status=${f.status}`} className="hover:underline">
                    {f.status}
                  </Link>
                  <span className="tabular-nums">{f.n}</span>
                </li>
              ))}
          </ul>
        </Card>
        <Card>
          <CardTitle>Nightly runs</CardTitle>
          <ul className="space-y-2 text-sm">
            {crons.length === 0 ? <li className="text-muted-foreground">No runs yet.</li> : null}
            {crons.map((c) => (
              <li key={c.id}>
                <span className="font-medium">{c.name}</span> · {fmtDate(c.last_run_at)}
                <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 text-xs">
                  {JSON.stringify(c.last_result, null, 0)}
                </pre>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
