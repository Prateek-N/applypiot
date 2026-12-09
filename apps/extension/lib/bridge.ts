import type { FillPlanResponse } from "@applypilot/shared";
import { browser } from "wxt/browser";
import type { Bridge } from "./engine";
import type { BgMessage, Reply } from "./messages";

/** Content-script side: every network call goes through the background worker. */
export async function sendBg<T>(msg: BgMessage): Promise<T> {
  const reply = (await browser.runtime.sendMessage(msg)) as Reply<T> | undefined;
  if (!reply) throw new Error("ApplyPilot background did not respond");
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

export const contentBridge: Bridge = {
  plan: (req) => sendBg<FillPlanResponse>({ type: "api", path: "/api/fill/plan", body: req }),
  fetchFile: (url) => sendBg<{ b64: string; type: string }>({ type: "fetch_file", url }),
};
