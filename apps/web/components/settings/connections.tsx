"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, CardTitle } from "@/components/ui";
import { api, fmtDate } from "@/lib/utils";

interface Token {
  id: string;
  label: string | null;
  created_at: string;
  last_seen: string | null;
  revoked: boolean;
}

/** Extension pairing with a one-time code; token list with revoke (section 3.1 step 7, section 11). */
export function ExtensionPanel() {
  const [code, setCode] = useState<{ code: string; expires_at: string } | null>(null);
  const [tokens, setTokens] = useState<Token[]>([]);
  const load = useCallback(() => {
    api<Token[]>("/api/extension/tokens")
      .then(setTokens)
      .catch(() => {});
  }, []);
  useEffect(load, [load]);
  return (
    <div className="space-y-4">
      <Card>
        <CardTitle>Pair the Chrome extension</CardTitle>
        <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm">
          <li>Install the extension (Load unpacked → apps/extension/.output/chrome-mv3).</li>
          <li>Open its popup, enter this site&apos;s URL and the code below.</li>
        </ol>
        <Button
          onClick={() =>
            api<{ code: string; expires_at: string }>("/api/extension/code", { method: "POST" }).then(setCode)
          }
        >
          Generate pairing code
        </Button>
        {code ? (
          <p className="mt-3 text-sm">
            Code:{" "}
            <span className="rounded bg-muted px-2 py-1 font-mono text-lg tracking-widest">{code.code}</span>{" "}
            <span className="text-muted-foreground">expires {fmtDate(code.expires_at)}</span>
          </p>
        ) : null}
      </Card>
      <Card>
        <CardTitle>Paired browsers</CardTitle>
        <ul className="divide-y divide-border text-sm">
          {tokens.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-2">
              <span className="max-w-md truncate">{t.label ?? "Chrome"}</span>
              <span className="text-muted-foreground">
                paired {fmtDate(t.created_at)} · seen {fmtDate(t.last_seen)}
              </span>
              {t.revoked ? (
                <Badge tone="red" className="ml-auto">
                  revoked
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-danger"
                  onClick={() => api(`/api/extension/tokens/${t.id}`, { method: "DELETE" }).then(load)}
                >
                  Revoke
                </Button>
              )}
            </li>
          ))}
          {tokens.length === 0 ? <li className="py-2 text-muted-foreground">None yet.</li> : null}
        </ul>
      </Card>
    </div>
  );
}

/** Gmail OAuth (gmail.readonly + gmail.compose), Testing mode (section 2). */
export function GmailPanel({
  connected,
  flash,
}: {
  connected: { email: string | null; last_sync_at: string | null } | null;
  flash: string | null;
}) {
  return (
    <Card className="space-y-3">
      <CardTitle>Gmail</CardTitle>
      {flash === "connected" ? <Badge tone="green">Connected</Badge> : null}
      {flash === "error" ? (
        <Badge tone="red">Connection failed — check the account and try again</Badge>
      ) : null}
      {connected ? (
        <p className="text-sm">
          Connected as <b>{connected.email}</b>. Last sync {fmtDate(connected.last_sync_at)}.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Not connected.</p>
      )}
      <p className="text-xs text-muted-foreground">
        Reads the last day of mail hourly to update statuses (gmail.readonly) and saves drafts only
        (gmail.compose). It never sends. Your Google Cloud OAuth app should stay in Testing mode with you as
        the only test user.
      </p>
      <a
        href="/api/gmail/connect"
        className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
      >
        {connected ? "Reconnect Gmail" : "Connect Gmail"}
      </a>
    </Card>
  );
}
