"use client";

import { type AtsType, AUTO_SUBMIT_ATS, JOB_STATUSES } from "@applypilot/shared";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { api } from "@/lib/utils";

/** Review-queue actions (F7.4): Approve (to auto queue), Open (one-click apply), Skip. */
export function ReviewActions({ id, applyUrl, ats }: { id: string; applyUrl: string; ats: AtsType }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function patch(json: object) {
    setBusy(true);
    try {
      await api(`/api/jobs/${id}`, { method: "PATCH", json });
      router.refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  const canAuto = AUTO_SUBMIT_ATS.includes(ats);
  return (
    <div className="flex flex-wrap gap-2">
      <Button
        size="sm"
        disabled={busy || !canAuto}
        title={
          canAuto
            ? "Move to the overnight auto queue"
            : "Only Greenhouse, Lever and Ashby can be auto-submitted"
        }
        onClick={() => patch({ queue: "auto" })}
      >
        Approve
      </Button>
      <a
        href={applyUrl}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex h-8 items-center rounded-md border border-border px-3 text-sm font-medium hover:bg-muted"
      >
        Open
      </a>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        onClick={() => patch({ status: "skipped", queue: "none" })}
      >
        Skip
      </Button>
    </div>
  );
}

/** Status pipeline editable by hand (F7.5). */
export function StatusSelect({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  return (
    <Select
      defaultValue={status}
      onChange={async (e) => {
        try {
          await api(`/api/jobs/${id}`, { method: "PATCH", json: { status: e.target.value } });
          router.refresh();
        } catch (err) {
          alert(err instanceof Error ? err.message : "Failed");
        }
      }}
    >
      {JOB_STATUSES.map((s) => (
        <option key={s} value={s}>
          {s}
        </option>
      ))}
    </Select>
  );
}

export function EmailDraftButton({ id }: { id: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          setMsg("Drafting…");
          try {
            const r = await api<{ to: string }>(`/api/jobs/${id}/email-draft`, { method: "POST" });
            setMsg(`Draft saved in Gmail (to ${r.to}). Review and send it yourself.`);
          } catch (e) {
            setMsg(e instanceof Error ? e.message : "Failed");
          }
        }}
      >
        Draft email in Gmail
      </Button>
      {msg ? <span className="text-xs text-muted-foreground">{msg}</span> : null}
    </span>
  );
}
