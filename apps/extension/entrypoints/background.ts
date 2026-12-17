import { detectBlocker, looksLikeConfirmation, type RunnerClaim } from "@applypilot/shared";
import { browser } from "wxt/browser";
import { defineBackground } from "wxt/utils/define-background";
import { ApiError, apiFetch, CONTENT_ALLOWED_PATHS, fetchFileBase64 } from "@/lib/api";
import type { BgMessage, ContentMessage, Reply, RunnerFillResult } from "@/lib/messages";
import { captureWindow } from "@/lib/screenshot";
import { getStored, setStored } from "@/lib/storage";

const TICK = "runner-tick";
const NEXT = "runner-next";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default defineBackground(() => {
  // F6.1: poll every 5 minutes. MV3 workers die when idle, so all runner state lives on the server (lease).
  const ensureAlarm = async () => {
    if (!(await browser.alarms.get(TICK)))
      await browser.alarms.create(TICK, { periodInMinutes: 5, delayInMinutes: 1 });
  };
  browser.runtime.onInstalled.addListener(() => void ensureAlarm());
  browser.runtime.onStartup.addListener(() => void ensureAlarm());
  void ensureAlarm();

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === TICK || alarm.name === NEXT) void runnerTick();
  });

  browser.runtime.onMessage.addListener((raw: unknown, sender, sendResponse) => {
    handle(raw as BgMessage, sender)
      .then((data) => sendResponse({ ok: true, data } satisfies Reply<unknown>))
      .catch((err: unknown) =>
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          status: err instanceof ApiError ? err.status : undefined,
        } satisfies Reply<unknown>),
      );
    return true;
  });
});

/* ------------------------------------------------------------------ */
/* Message handling                                                    */
/* ------------------------------------------------------------------ */

async function handle(msg: BgMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const fromPage = Boolean(sender.tab);
  switch (msg.type) {
    case "api":
      // Pages may only reach the endpoints the content script needs.
      if (fromPage && !CONTENT_ALLOWED_PATHS.has(msg.path)) throw new Error("Path not allowed");
      return apiFetch(msg.path, { method: msg.method, body: msg.body });
    case "fetch_file":
      return fetchFileBase64(msg.url);
    case "capture":
      if (!sender.tab?.windowId) throw new Error("No window");
      return captureWindow(sender.tab.windowId);
    case "assist_submitted":
      if (!sender.tab?.id || !sender.tab.windowId) throw new Error("No tab");
      return assistSubmitted(msg, sender.tab.id, sender.tab.windowId, sender.tab.url ?? "");
    case "runner_tick":
      if (fromPage) throw new Error("Not allowed");
      void runnerTick();
      return true;
    case "inject":
      if (fromPage) throw new Error("Not allowed");
      // allFrames: many ATS apply forms (Manatal, embedded Greenhouse/Workday)
      // live in an iframe, so inject into every frame of the tab.
      await browser.scripting.executeScript({
        target: { tabId: msg.tabId, allFrames: true },
        files: ["/content-scripts/content.js"],
      });
      return true;
  }
}

/* ------------------------------------------------------------------ */
/* Page inspection (runs in the page via scripting.executeScript)      */
/* ------------------------------------------------------------------ */

interface Probe {
  text: string;
  url: string;
  captcha: boolean;
  password: boolean;
}

/** Self-contained: serialized into the page, so it can't use imports. */
function probePage(): Probe {
  const visible = (el: Element) => {
    const r = (el as HTMLElement).getBoundingClientRect();
    const s = getComputedStyle(el as HTMLElement);
    return r.width > 60 && r.height > 60 && s.visibility !== "hidden" && s.display !== "none";
  };
  const captcha = Array.from(
    document.querySelectorAll(
      "iframe[src*='recaptcha'][src*='bframe'], iframe[src*='hcaptcha'], iframe[src*='turnstile'], iframe[title*='challenge' i]",
    ),
  ).some(visible);
  const pwd = document.querySelector("input[type=password]");
  return {
    // biome-ignore lint/performance/useDomNodeTextContent: rendered text only; textContent includes script source
    text: (document.body?.innerText ?? "").slice(0, 20_000),
    url: location.href,
    captcha,
    password: Boolean(pwd && visible(pwd)),
  };
}

async function probe(tabId: number): Promise<Probe | null> {
  try {
    const [res] = await browser.scripting.executeScript({ target: { tabId }, func: probePage });
    return (res?.result as Probe | undefined) ?? null;
  } catch {
    return null; // mid-navigation
  }
}

type WatchResult = { kind: "confirmed" | "navigated" | "blocked" | "timeout"; text: string; reason?: string };

/** Watch a tab after submit for a confirmation page (F6.3). */
async function watchAfterSubmit(tabId: number, startUrl: string, timeoutMs: number): Promise<WatchResult> {
  const end = Date.now() + timeoutMs;
  let last: Probe | null = null;
  while (Date.now() < end) {
    await sleep(2000);
    const p = await probe(tabId);
    if (!p) continue;
    last = p;
    if (looksLikeConfirmation(p.text)) return { kind: "confirmed", text: p.text };
    if (p.captcha) return { kind: "blocked", text: p.text, reason: "CAPTCHA appeared after submit" };
    const textBlocker = detectBlocker(p.text.slice(0, 3000));
    if (textBlocker) return { kind: "blocked", text: p.text, reason: `${textBlocker} after submit` };
  }
  if (last && last.url.split("#")[0] !== startUrl.split("#")[0])
    return { kind: "navigated", text: last.text };
  return { kind: "timeout", text: last?.text ?? "" };
}

/* ------------------------------------------------------------------ */
/* One-click: log what I submitted                                     */
/* ------------------------------------------------------------------ */

async function assistSubmitted(
  msg: Extract<BgMessage, { type: "assist_submitted" }>,
  tabId: number,
  windowId: number,
  url: string,
): Promise<{ logged: boolean }> {
  let screenshot = await captureWindow(windowId);
  let confirmation: string | null = null;
  if (!msg.force) {
    const watch = await watchAfterSubmit(tabId, url, 30_000);
    if (watch.kind === "timeout" || watch.kind === "blocked") return { logged: false };
    confirmation = watch.text;
    screenshot = (await captureWindow(windowId)) ?? screenshot;
  }
  await apiFetch("/api/applications", {
    body: {
      job_id: msg.job_id,
      answers: msg.answers,
      cover_letter: msg.cover_letter,
      resume_version_id: msg.resume_version_id,
      submitted_by: "me",
      screenshot,
      confirmation_text: confirmation,
      page_url: url,
    },
  });
  // F1.4: answers I typed for unknown questions go to the bank.
  for (const l of msg.learn.slice(0, 30)) {
    await apiFetch("/api/fill/learn", { body: { question: l.question, answer: l.answer } }).catch(() => {});
  }
  return { logged: true };
}

/* ------------------------------------------------------------------ */
/* Overnight runner (F6)                                               */
/* ------------------------------------------------------------------ */

let running = false;

async function note(message: string) {
  await setStored({ lastRunner: { at: new Date().toISOString(), message } });
}

async function waitForComplete(tabId: number, timeoutMs = 45_000): Promise<void> {
  const tab = await browser.tabs.get(tabId);
  if (tab.status === "complete") return;
  await new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => {
      browser.tabs.onUpdated.removeListener(listener);
      reject(new Error("Page load timed out"));
    }, timeoutMs);
    const listener = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === "complete") {
        clearTimeout(t);
        browser.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    browser.tabs.onUpdated.addListener(listener);
  });
}

async function sendToTab<T>(tabId: number, msg: ContentMessage, tries = 10): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const reply = (await browser.tabs.sendMessage(tabId, msg)) as Reply<T> | undefined;
      if (reply?.ok) return reply.data;
      if (reply && !reply.ok) throw new Error(reply.error);
    } catch (err) {
      lastErr = err;
      if (err instanceof Error && !/Receiving end does not exist|Could not establish/i.test(err.message))
        throw err;
    }
    if (i === 2) {
      // Not a statically matched host: inject (works only where a host permission exists).
      // allFrames so an embedded ATS iframe (Manatal etc.) gets the content script too.
      await browser.scripting
        .executeScript({ target: { tabId, allFrames: true }, files: ["/content-scripts/content.js"] })
        .catch(() => {});
    }
    await sleep(1000);
  }
  throw lastErr instanceof Error ? lastErr : new Error("Content script not reachable");
}

async function scheduleNext(iso: string | null) {
  if (!iso) return;
  const when = new Date(iso).getTime();
  if (when > Date.now()) await browser.alarms.create(NEXT, { when: when + 1000 });
}

async function report(jobId: string, result: "submitted" | "needs_review" | "failed", reason: string | null) {
  const r = await apiFetch<{ next_run_after: string | null }>("/api/runner/report", {
    body: { job_id: jobId, result, reason },
  }).catch(() => null);
  await scheduleNext(r?.next_run_after ?? null);
}

/** Claim one job, apply in a dedicated runner window, report back (F6.2). */
export async function runnerTick(): Promise<void> {
  if (running) return;
  const stored = await getStored();
  if (!stored.token || !stored.runnerEnabled) return;
  if (stored.killSwitch) {
    await note("Kill switch is on");
    return;
  }
  running = true;
  let windowId: number | undefined;
  let jobId: string | undefined;
  try {
    const claim = await apiFetch<RunnerClaim>("/api/runner/claim", { method: "POST" });
    if (claim.kill_switch !== stored.killSwitch) await setStored({ killSwitch: claim.kill_switch });
    if (!claim.job) {
      await note(claim.reason ?? "Nothing to do");
      await scheduleNext(claim.next_run_after);
      return;
    }
    jobId = claim.job.id;
    await note(`Applying: ${claim.job.title} at ${claim.job.company}`);

    // Its own normal (not minimized) window so captureVisibleTab works.
    const win = await browser.windows.create({
      url: claim.job.apply_url,
      focused: false,
      type: "normal",
      state: "normal",
      width: 1280,
      height: 900,
    });
    windowId = win?.id;
    const tabId = win?.tabs?.[0]?.id;
    if (!tabId || !windowId) throw new Error("Could not open runner window");
    await waitForComplete(tabId);

    const fill = await sendToTab<RunnerFillResult>(tabId, { type: "runner_fill", job_id: jobId });
    if (fill.status === "blocked") {
      await report(jobId, "needs_review", fill.reason);
      await note(`Queued for review: ${fill.reason}`);
      return;
    }
    // Last check of the kill switch right before pressing Submit.
    if ((await getStored()).killSwitch) {
      await report(jobId, "needs_review", "Kill switch turned on before submit");
      return;
    }
    const startUrl = (await browser.tabs.get(tabId)).url ?? claim.job.apply_url;
    const preShot = await captureWindow(windowId);
    await sendToTab(tabId, { type: "runner_submit" });
    const watch = await watchAfterSubmit(tabId, startUrl, 60_000);

    if (watch.kind === "blocked") {
      await report(jobId, "needs_review", watch.reason ?? "Blocked after submit");
      await note(`Blocked after submit: ${watch.reason}`);
      return;
    }
    if (watch.kind === "timeout") {
      // Don't retry automatically: it may have gone through.
      await report(jobId, "needs_review", "Submitted but no confirmation seen — check this one by hand");
      await note("No confirmation after submit");
      return;
    }
    const shot = (await captureWindow(windowId)) ?? preShot;
    await apiFetch("/api/applications", {
      body: {
        job_id: jobId,
        answers: fill.answers,
        cover_letter: fill.plan.cover_letter,
        resume_version_id: fill.plan.resume?.version_id ?? null,
        submitted_by: "auto",
        screenshot: shot,
        confirmation_text: watch.text,
        page_url: startUrl,
      },
    });
    await report(jobId, "submitted", null);
    await note(`Applied: ${claim.job.title} at ${claim.job.company}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (jobId) await report(jobId, "failed", message.slice(0, 500));
    await note(`Error: ${message}`);
  } finally {
    if (windowId) await browser.windows.remove(windowId).catch(() => {});
    running = false;
  }
}
