"use client";

import { HARD_DAILY_CAP } from "@applypilot/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, CardTitle, Input, Label } from "@/components/ui";
import { api } from "@/lib/utils";

interface Settings {
  auto_submit: boolean;
  daily_cap: number;
  min_score: number;
  window_start: string;
  window_end: string;
  timezone: string;
  kill_switch: boolean;
  per_site_submit: Record<string, boolean | undefined>;
  window_override_until: string | null;
}

/** Automation rules (section 3.1 step 6). */
export function AutomationPanel({ initial }: { initial: Settings }) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);

  async function save(extra: object = {}) {
    try {
      await api("/api/settings", {
        method: "PUT",
        json: {
          auto_submit: v.auto_submit,
          daily_cap: v.daily_cap,
          min_score: v.min_score,
          window_start: v.window_start,
          window_end: v.window_end,
          timezone: v.timezone,
          per_site_submit: v.per_site_submit,
          ...extra,
        },
      });
      setMsg("Saved.");
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <CardTitle>Overnight auto-apply</CardTitle>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={v.auto_submit}
            onChange={(e) => setV({ ...v, auto_submit: e.target.checked })}
          />
          Auto-submit overnight on Greenhouse, Lever and Ashby
        </label>
        <p className="text-xs text-muted-foreground">
          Tip: keep this off for the first week and use the review queue, then turn it on with a cap of 5.
        </p>
        <div className="grid gap-3 md:grid-cols-5">
          <div>
            <Label htmlFor="daily_cap">Daily cap (max {HARD_DAILY_CAP})</Label>
            <Input
              id="daily_cap"
              type="number"
              min={0}
              max={HARD_DAILY_CAP}
              value={v.daily_cap}
              onChange={(e) => setV({ ...v, daily_cap: Math.min(HARD_DAILY_CAP, Number(e.target.value)) })}
            />
          </div>
          <div>
            <Label htmlFor="min_score">Minimum match score</Label>
            <Input
              id="min_score"
              type="number"
              min={0}
              max={100}
              value={v.min_score}
              onChange={(e) => setV({ ...v, min_score: Number(e.target.value) })}
            />
          </div>
          <div>
            <Label htmlFor="window_start">Window start</Label>
            <Input
              id="window_start"
              type="time"
              value={v.window_start}
              onChange={(e) => setV({ ...v, window_start: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="window_end">Window end</Label>
            <Input
              id="window_end"
              type="time"
              value={v.window_end}
              onChange={(e) => setV({ ...v, window_end: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="timezone">Time zone</Label>
            <Input
              id="timezone"
              value={v.timezone}
              onChange={(e) => setV({ ...v, timezone: e.target.value })}
            />
          </div>
        </div>
      </Card>
      <Card className="space-y-2">
        <CardTitle>One-click apply: “submit for me”</CardTitle>
        <p className="text-xs text-muted-foreground">
          When on, the extension presses Submit after filling — only if every quality gate passes. LinkedIn,
          Indeed and Workday are never submitted automatically.
        </p>
        {(["greenhouse", "lever", "ashby"] as const).map((ats) => (
          <label key={ats} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(v.per_site_submit[ats])}
              onChange={(e) =>
                setV({ ...v, per_site_submit: { ...v.per_site_submit, [ats]: e.target.checked } })
              }
            />
            {ats}
          </label>
        ))}
      </Card>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => save()}>Save automation rules</Button>
        <Button
          variant="outline"
          onClick={() => save({ window_override_minutes: 60 })}
          title="Test the overnight flow now"
        >
          Open window now (60 min test)
        </Button>
        {v.window_override_until ? (
          <Button variant="ghost" onClick={() => save({ window_override_minutes: 0 })}>
            Clear test window
          </Button>
        ) : null}
        {msg ? <span className="text-sm text-muted-foreground">{msg}</span> : null}
      </div>
    </div>
  );
}
