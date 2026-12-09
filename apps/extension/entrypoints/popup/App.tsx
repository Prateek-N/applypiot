import { useCallback, useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { apiFetch } from "@/lib/api";
import type { BgMessage, ContentMessage, Reply } from "@/lib/messages";
import { getStored, type Stored, setStored } from "@/lib/storage";

interface ServerSettings {
  kill_switch: boolean;
  auto_submit: boolean;
  window_open: boolean;
  window_start: string;
  window_end: string;
  daily_cap: number;
  submitted_today: number;
}

async function activeTab() {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function bg<T>(msg: BgMessage): Promise<T> {
  const r = (await browser.runtime.sendMessage(msg)) as Reply<T>;
  if (!r.ok) throw new Error(r.error);
  return r.data;
}

/** Make sure our content script is in the active tab; ask for this site's permission if needed (section 11). */
async function ensureContent(tabId: number, url: string): Promise<void> {
  try {
    const r = (await browser.tabs.sendMessage(tabId, {
      type: "page_state",
    } satisfies ContentMessage)) as Reply<unknown>;
    if (r?.ok) return;
  } catch {
    // not injected yet
  }
  const origin = `${new URL(url).origin}/*`;
  const has = await browser.permissions.contains({ origins: [origin] });
  if (!has) {
    const granted = await browser.permissions.request({ origins: [origin] });
    if (!granted) throw new Error("Permission for this site was not granted");
  }
  await bg({ type: "inject", tabId });
  await new Promise((r) => setTimeout(r, 300));
}

export function App() {
  const [stored, setS] = useState<Stored | null>(null);
  const [server, setServer] = useState<ServerSettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [url, setUrl] = useState("");

  const refresh = useCallback(async () => {
    const s = await getStored();
    setS(s);
    setUrl(s.serverUrl);
    if (s.token) {
      try {
        const st = await apiFetch<ServerSettings>("/api/settings");
        setServer(st);
        if (st.kill_switch !== s.killSwitch) {
          await setStored({ killSwitch: st.kill_switch });
          setS({ ...s, killSwitch: st.kill_switch });
        }
      } catch (e) {
        setMsg(e instanceof Error ? e.message : String(e));
      }
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!stored) return null;

  async function pair() {
    setMsg(null);
    try {
      const clean = url.replace(/\/$/, "");
      const origin = `${new URL(clean).origin}/*`;
      if (!(await browser.permissions.contains({ origins: [origin] }))) {
        if (!(await browser.permissions.request({ origins: [origin] })))
          throw new Error("Permission for the server was not granted");
      }
      await setStored({ serverUrl: clean });
      const { token } = await apiFetch<{ token: string }>("/api/extension/pair", {
        body: { code: code.trim().toUpperCase() },
      });
      await setStored({ token });
      setCode("");
      await refresh();
      setMsg("Paired.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  async function toggleKill() {
    const next = !stored!.killSwitch;
    // Local first, so it works even if the server is unreachable.
    await setStored({ killSwitch: next });
    setS({ ...stored!, killSwitch: next });
    try {
      await apiFetch("/api/settings", { method: "PUT", body: { kill_switch: next } });
    } catch (e) {
      setMsg(`Saved locally; server not updated: ${e instanceof Error ? e.message : e}`);
    }
    await refresh();
  }

  async function onPage(type: "open_panel" | "save_job") {
    setMsg(null);
    try {
      const tab = await activeTab();
      if (!tab?.id || !tab.url?.startsWith("http")) throw new Error("Open a job page first");
      await ensureContent(tab.id, tab.url);
      const r = (await browser.tabs.sendMessage(tab.id, { type } satisfies ContentMessage)) as Reply<unknown>;
      if (!r.ok) throw new Error(r.error);
      setMsg(type === "save_job" ? "Saved to ApplyPilot." : "Filling on the page…");
      if (type === "open_panel") window.close();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  const btn = "rounded-md px-3 py-1.5 text-sm font-medium";
  return (
    <div className="space-y-3 p-4 text-stone-900">
      <div className="flex items-center justify-between">
        <h1 className="text-base font-semibold">ApplyPilot</h1>
        {stored.token ? (
          <button
            type="button"
            onClick={toggleKill}
            className={`${btn} ${stored.killSwitch ? "bg-red-700 text-white" : "border border-stone-300"}`}
          >
            {stored.killSwitch ? "■ Stopped — resume" : "Kill switch"}
          </button>
        ) : null}
      </div>

      {!stored.token ? (
        <div className="space-y-2">
          <p className="text-sm text-stone-600">
            Pair with your dashboard: Settings → Extension → Generate pairing code.
          </p>
          <label className="block text-xs font-medium">
            Dashboard URL
            <input
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 text-sm"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <label className="block text-xs font-medium">
            Pairing code
            <input
              className="mt-1 w-full rounded border border-stone-300 px-2 py-1 font-mono text-sm tracking-widest"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              maxLength={12}
            />
          </label>
          <button
            type="button"
            className={`${btn} w-full bg-blue-700 text-white`}
            onClick={pair}
            disabled={code.length < 6}
          >
            Pair
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              className={`${btn} bg-blue-700 text-white`}
              onClick={() => onPage("open_panel")}
            >
              Apply on this page
            </button>
            <button
              type="button"
              className={`${btn} border border-stone-300`}
              onClick={() => onPage("save_job")}
            >
              Save this job
            </button>
          </div>
          {server ? (
            <div className="rounded-md bg-stone-100 p-2 text-xs">
              <div>
                Auto-submit: <b>{server.auto_submit ? "on" : "off"}</b> · window {server.window_start}–
                {server.window_end} {server.window_open ? "(open)" : "(closed)"}
              </div>
              <div>
                Overnight today: {server.submitted_today}/{server.daily_cap}
              </div>
              {stored.lastRunner ? (
                <div className="mt-1 text-stone-600">
                  Runner: {stored.lastRunner.message} ({new Date(stored.lastRunner.at).toLocaleTimeString()})
                </div>
              ) : null}
            </div>
          ) : null}
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={stored.runnerEnabled}
              onChange={async (e) => {
                await setStored({ runnerEnabled: e.target.checked });
                await refresh();
              }}
            />
            Run the overnight queue in this browser
          </label>
          <div className="flex gap-2 text-xs">
            <button
              type="button"
              className="underline"
              onClick={() => bg({ type: "runner_tick" }).then(() => setMsg("Runner checked."))}
            >
              Check runner now
            </button>
            <a className="underline" href={stored.serverUrl} target="_blank" rel="noreferrer">
              Dashboard
            </a>
            <button
              type="button"
              className="ml-auto text-stone-500 underline"
              onClick={async () => {
                await setStored({ token: null });
                await refresh();
              }}
            >
              Unpair
            </button>
          </div>
          <details className="text-xs text-stone-500">
            <summary>Server (dev toggle)</summary>
            <div className="mt-1 flex gap-1">
              <input
                className="w-full rounded border border-stone-300 px-2 py-1"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
              />
              <button
                type="button"
                className="rounded border border-stone-300 px-2"
                onClick={async () => {
                  await setStored({ serverUrl: url.replace(/\/$/, ""), token: null });
                  setMsg("Server changed — pair again.");
                  await refresh();
                }}
              >
                Set
              </button>
            </div>
            <p className="mt-1">Production: {__APP_URL__} · Dev: http://localhost:3000</p>
          </details>
        </>
      )}
      {msg ? <p className="text-xs text-stone-700">{msg}</p> : null}
    </div>
  );
}
