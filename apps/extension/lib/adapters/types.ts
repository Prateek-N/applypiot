import type { AtsType } from "@applypilot/shared";

export interface JobInfo {
  title: string | null;
  company: string | null;
  description: string;
}

/** Per-ATS adapter (F5.2): hand-written selectors on top of the generic engine. */
export interface Adapter {
  id: string;
  ats: AtsType;
  matches(url: URL, doc: Document): boolean;
  formRoot(doc: Document): ParentNode | null;
  submitButton(doc: Document): HTMLElement | null;
  nextButton?(doc: Document): HTMLElement | null;
  jobInfo(doc: Document): JobInfo;
  hint?(el: Element, label: string): string | null;
  /** Whether this extension may ever press Submit itself on this site (section 2). */
  canAutoSubmit: boolean;
}

export const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

export function findButton(root: ParentNode, re: RegExp): HTMLElement | null {
  const buttons = Array.from(root.querySelectorAll<HTMLElement>("button, input[type=submit], [role=button]"));
  return (
    buttons.find((b) =>
      re.test(txt(b) || (b as HTMLInputElement).value || b.getAttribute("aria-label") || ""),
    ) ?? null
  );
}

export function metaContent(doc: Document, prop: string): string | null {
  return doc.querySelector(`meta[property="${prop}"], meta[name="${prop}"]`)?.getAttribute("content") ?? null;
}
