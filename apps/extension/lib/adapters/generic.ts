import { detectAts } from "@applypilot/shared";
import { ashby } from "./ashby";
import { greenhouse } from "./greenhouse";
import { lever } from "./lever";
import { indeed, linkedin } from "./linkedin";
import { type Adapter, findButton, metaContent, txt } from "./types";
import { workday } from "./workday";

/** Best-effort engine for every other site (iCIMS, SmartRecruiters, company forms…). */
export const generic: Adapter = {
  id: "generic",
  ats: "other",
  canAutoSubmit: false,
  matches: () => true,
  formRoot: (doc) => {
    // The form with the most fields wins.
    const forms = Array.from(doc.querySelectorAll("form"));
    let best: Element | null = null;
    let bestN = 0;
    for (const f of forms) {
      const n = f.querySelectorAll("input:not([type=hidden]), select, textarea").length;
      if (n > bestN) {
        best = f;
        bestN = n;
      }
    }
    return best ?? doc.body;
  },
  submitButton: (doc) => findButton(doc, /submit( application)?|apply now|send application/i),
  nextButton: (doc) => findButton(doc, /^(next|continue|save and continue)$/i),
  jobInfo: (doc) => ({
    title: metaContent(doc, "og:title") || txt(doc.querySelector("h1")) || doc.title || null,
    company: metaContent(doc, "og:site_name"),
    description: txt(doc.querySelector("main, article, [class*='description' i]") ?? doc.body).slice(
      0,
      30_000,
    ),
  }),
};

export const ADAPTERS: Adapter[] = [greenhouse, lever, ashby, workday, linkedin, indeed];

export function pickAdapter(doc: Document, href = doc.location?.href ?? ""): Adapter {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return generic;
  }
  const found = ADAPTERS.find((a) => a.matches(url, doc));
  if (found) return found;
  const ats = detectAts(href);
  return { ...generic, ats };
}
