"use client";

import type { ToneProfile } from "@applypilot/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Card, CardTitle, Label, Textarea } from "@/components/ui";
import { api } from "@/lib/utils";

/** Personal tone (F2.1, F2.3): samples → tone profile → sample paragraph I approve; banned phrases. */
export function TonePanel(props: {
  samples: string[];
  tone: ToneProfile | null;
  sample: string | null;
  approved: boolean;
  banned: string[];
}) {
  const router = useRouter();
  const [samples, setSamples] = useState<string[]>(() => {
    const s = [...props.samples];
    while (s.length < 3) s.push("");
    return s;
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [banned, setBanned] = useState(props.banned.join("\n"));

  async function build() {
    setBusy(true);
    setMsg("Building tone profile…");
    try {
      await api("/api/tone/build", { method: "POST", json: { samples: samples.filter((s) => s.trim()) } });
      setMsg("Done. Read the sample paragraph and approve it if it sounds like you.");
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>Writing samples (3 to 5)</CardTitle>
        <p className="mb-3 text-sm text-muted-foreground">
          Paste things you wrote yourself: cover letters, emails, posts. At least 50 characters each.
        </p>
        <div className="space-y-2">
          {samples.map((s, i) => (
            <Textarea
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed list of slots
              key={i}
              rows={5}
              value={s}
              placeholder={`Sample ${i + 1}`}
              onChange={(e) => setSamples(samples.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          {samples.length < 5 ? (
            <Button variant="outline" size="sm" onClick={() => setSamples([...samples, ""])}>
              Add sample
            </Button>
          ) : null}
          <Button
            size="sm"
            onClick={build}
            disabled={busy || samples.filter((s) => s.trim().length >= 50).length < 3}
          >
            Build tone profile
          </Button>
          {msg ? <span className="text-sm text-muted-foreground">{msg}</span> : null}
        </div>
      </Card>

      {props.tone ? (
        <Card>
          <CardTitle>
            Tone profile{" "}
            {props.approved ? <Badge tone="green">approved</Badge> : <Badge tone="amber">not approved</Badge>}
          </CardTitle>
          <pre className="overflow-x-auto rounded bg-muted p-3 text-xs">
            {JSON.stringify(props.tone, null, 2)}
          </pre>
          {props.sample ? (
            <>
              <Label className="mt-3">Sample paragraph</Label>
              <blockquote className="whitespace-pre-wrap border-l-4 border-primary pl-3 text-sm">
                {props.sample}
              </blockquote>
            </>
          ) : null}
          <div className="mt-3 flex gap-2">
            <Button
              size="sm"
              onClick={async () => {
                await api("/api/profile", { method: "PUT", json: { tone_approved: true } });
                router.refresh();
              }}
            >
              Approve
            </Button>
            <Button size="sm" variant="outline" onClick={build} disabled={busy}>
              Try again
            </Button>
          </div>
        </Card>
      ) : null}

      <Card>
        <CardTitle>Banned phrases</CardTitle>
        <p className="mb-2 text-sm text-muted-foreground">
          One per line. Every draft is checked; if any appear it is rewritten once, and auto-submit is
          blocked.
        </p>
        <Textarea rows={8} value={banned} onChange={(e) => setBanned(e.target.value)} />
        <Button
          size="sm"
          className="mt-2"
          onClick={async () => {
            await api("/api/profile", {
              method: "PUT",
              json: {
                banned_phrases: banned
                  .split("\n")
                  .map((s) => s.trim())
                  .filter(Boolean),
              },
            });
            router.refresh();
          }}
        >
          Save banned phrases
        </Button>
      </Card>
    </div>
  );
}
