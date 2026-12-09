import { browser } from "wxt/browser";

/**
 * Screenshot of a tab's window (proof of submission). captureVisibleTab only works on a visible,
 * non-minimized window, which is why the runner uses its own normal window (F6 notes).
 */
export async function captureWindow(windowId: number): Promise<string | null> {
  try {
    return await browser.tabs.captureVisibleTab(windowId, { format: "png" });
  } catch (err) {
    console.warn("[applypilot] screenshot failed", err);
    return null;
  }
}
