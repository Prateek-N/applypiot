import { browser } from "wxt/browser";

export interface Stored {
  token: string | null;
  serverUrl: string;
  /** Local mirror of the kill switch so it works even when the server is unreachable. */
  killSwitch: boolean;
  /** The overnight runner can be paused per browser. */
  runnerEnabled: boolean;
  lastRunner: { at: string; message: string } | null;
}

const DEFAULTS: Stored = {
  token: null,
  serverUrl: __APP_URL__,
  killSwitch: false,
  runnerEnabled: true,
  lastRunner: null,
};

/** Token lives in chrome.storage.local (section 11). */
export async function getStored(): Promise<Stored> {
  const raw = (await browser.storage.local.get(
    Object.keys(DEFAULTS) as Array<keyof Stored>,
  )) as Partial<Stored>;
  return { ...DEFAULTS, ...raw };
}

export async function setStored(patch: Partial<Stored>): Promise<void> {
  await browser.storage.local.set(patch);
}
