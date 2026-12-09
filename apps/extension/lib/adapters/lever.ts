import { type Adapter, findButton, metaContent, txt } from "./types";

const NAME_HINTS: Record<string, string> = {
  name: "full_name",
  email: "email",
  phone: "phone",
  location: "location",
  org: "current_company",
  "urls[LinkedIn]": "linkedin",
  "urls[GitHub]": "github",
  "urls[Github]": "github",
  "urls[Portfolio]": "portfolio",
  "urls[Other]": "portfolio",
  resume: "resume",
  comments: "cover_letter",
};

/** Lever (jobs.lever.co/<company>/<id>/apply). */
export const lever: Adapter = {
  id: "lever",
  ats: "lever",
  canAutoSubmit: true,
  matches: (url) => /(^|\.)lever\.co$/.test(url.hostname),
  formRoot: (doc) =>
    doc.querySelector("#application-form, form.application-form, form[action*='apply']") ??
    doc.querySelector("form"),
  submitButton: (doc) =>
    doc.querySelector<HTMLElement>(
      "#btn-submit, button[data-qa=btn-submit], button.postings-btn[type=submit]",
    ) ?? findButton(doc, /submit application/i),
  jobInfo: (doc) => ({
    title:
      txt(doc.querySelector(".posting-headline h2, .posting-header h2, h2")) || metaContent(doc, "og:title"),
    company:
      metaContent(doc, "og:site_name") ||
      txt(doc.querySelector(".main-header-logo img")?.parentElement ?? null) ||
      null,
    description: txt(
      doc.querySelector(
        ".posting-page .content, .section-wrapper.page-full-width, .posting-description, body",
      ),
    ).slice(0, 30_000),
  }),
  hint: (el) => {
    const name = el.getAttribute("name") ?? "";
    if (NAME_HINTS[name]) return NAME_HINTS[name]!;
    if ((el as HTMLInputElement).type === "file" && /resume/i.test(el.id + name)) return "resume";
    return null;
  },
};
