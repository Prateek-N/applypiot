import { detectBlocker, looksLikeConfirmation } from "@applypilot/shared";
import { isVisible } from "./extract";
import type { PageState } from "./messages";

/**
 * CAPTCHA / login wall detection (section 2: stop and queue, never try to get around it).
 * Only *visible* challenges count: many ATS forms load an invisible CAPTCHA script that never shows.
 */
export function visibleBlocker(doc: Document): string | null {
  const frames = Array.from(
    doc.querySelectorAll<HTMLElement>(
      "iframe[src*='recaptcha'][src*='bframe'], iframe[src*='hcaptcha'], iframe[src*='turnstile'], iframe[title*='challenge' i], .g-recaptcha:not([data-size=invisible]), .h-captcha:not([data-size=invisible]), .cf-turnstile",
    ),
  );
  if (
    frames.some((f) => {
      if (!isVisible(f)) return false;
      const r = f.getBoundingClientRect();
      return r.width > 60 && r.height > 60;
    })
  ) {
    return "captcha";
  }
  const pwd = doc.querySelector("input[type=password]");
  if (pwd && isVisible(pwd)) return "login_wall";
  // biome-ignore lint/performance/useDomNodeTextContent: rendered text only; textContent includes script source
  const text = (doc.body?.innerText ?? doc.body?.textContent ?? "").slice(0, 5000);
  return detectBlocker(text);
}

export function pageState(doc: Document): PageState {
  // biome-ignore lint/performance/useDomNodeTextContent: rendered text only (jsdom lacks innerText, hence the fallback)
  const text = (doc.body?.innerText ?? doc.body?.textContent ?? "").slice(0, 20_000);
  return {
    text,
    blocker: visibleBlocker(doc),
    confirmed: looksLikeConfirmation(text),
    url: doc.location.href,
  };
}
