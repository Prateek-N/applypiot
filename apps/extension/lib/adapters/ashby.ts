import { type Adapter, findButton, metaContent, txt } from "./types";

const HINTS: Record<string, string> = {
  _systemfield_name: "full_name",
  _systemfield_email: "email",
  _systemfield_phone: "phone",
  _systemfield_location: "location",
  _systemfield_resume: "resume",
  _systemfield_linkedin: "linkedin",
  _systemfield_github: "github",
  _systemfield_website: "portfolio",
  _systemfield_cover_letter: "cover_letter",
};

/** Ashby (jobs.ashbyhq.com/<company>/<id>/application). */
export const ashby: Adapter = {
  id: "ashby",
  ats: "ashby",
  canAutoSubmit: true,
  matches: (url) => /(^|\.)ashbyhq\.com$/.test(url.hostname),
  formRoot: (doc) =>
    doc.querySelector("[class*='application-form' i], form, [data-testid='application-form']") ?? doc.body,
  submitButton: (doc) =>
    doc.querySelector<HTMLElement>("button[class*='submit' i][type=submit], button[type=submit]") ??
    findButton(doc, /submit application/i),
  jobInfo: (doc) => ({
    title: txt(doc.querySelector("h1[class*='title' i], h1")) || metaContent(doc, "og:title"),
    company: metaContent(doc, "og:site_name") || null,
    description: txt(doc.querySelector("[class*='description' i], [class*='jobPosting' i], main")).slice(
      0,
      30_000,
    ),
  }),
  hint: (el) => {
    const key = el.getAttribute("name") ?? el.getAttribute("id") ?? "";
    for (const [k, v] of Object.entries(HINTS)) if (key.includes(k)) return v;
    return null;
  },
};
