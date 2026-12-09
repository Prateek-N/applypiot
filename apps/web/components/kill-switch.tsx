"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, cn } from "@/lib/utils";

/** Kill switch: stops all automation at once (section 2). */
export function KillSwitch({ initial }: { initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function toggle() {
    setBusy(true);
    try {
      await api("/api/settings", { method: "PUT", json: { kill_switch: !on } });
      setOn(!on);
      router.refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      aria-pressed={on}
      className={cn(
        "rounded-md px-3 py-1.5 text-xs font-semibold",
        on ? "bg-danger text-white" : "border border-border text-muted-foreground hover:bg-muted",
      )}
      title={on ? "All automation stopped. Click to resume." : "Click to stop all automation"}
    >
      {on ? "■ Automation stopped" : "Kill switch"}
    </button>
  );
}
