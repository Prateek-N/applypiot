import { type Adapter, findButton, txt } from "./types";

/**
 * LinkedIn Easy Apply modal. Fill only — never submits on its own (section 2, acceptance test 9).
 * No background crawling: the extension acts here only when I click.
 */
export const linkedin: Adapter = {
  id: "linkedin",
  ats: "linkedin",
  canAutoSubmit: false,
  matches: (url) => /(^|\.)linkedin\.com$/.test(url.hostname),
  formRoot: (doc) =>
    doc.querySelector(
      ".jobs-easy-apply-modal, [data-test-modal-id='easy-apply-modal'], .jobs-easy-apply-content, [role=dialog] form",
    ) ?? null,
  submitButton: (doc) => findButton(doc, /submit application/i),
  nextButton: (doc) => findButton(doc, /^(next|review|continue to next step)$/i),
  jobInfo: (doc) => ({
    title:
      txt(
        doc.querySelector(
          ".job-details-jobs-unified-top-card__job-title, .jobs-unified-top-card__job-title, h1",
        ),
      ) || null,
    company:
      txt(
        doc.querySelector(
          ".job-details-jobs-unified-top-card__company-name, .jobs-unified-top-card__company-name",
        ),
      ) || null,
    description: txt(
      doc.querySelector("#job-details, .jobs-description__content, .jobs-box__html-content"),
    ).slice(0, 30_000),
  }),
};

/** Indeed / Glassdoor / ZipRecruiter apply flows — fill only. */
export const indeed: Adapter = {
  id: "indeed",
  ats: "indeed",
  canAutoSubmit: false,
  matches: (url) => /(^|\.)indeed\.com$|(^|\.)glassdoor\.|(^|\.)ziprecruiter\.com$/.test(url.hostname),
  formRoot: (doc) => doc.querySelector("main form, form, main") ?? doc.body,
  submitButton: (doc) => findButton(doc, /submit (your )?application/i),
  nextButton: (doc) => findButton(doc, /^continue$|^next$/i),
  jobInfo: (doc) => ({
    title: txt(doc.querySelector("h1, [data-testid='jobTitle']")) || null,
    company: txt(doc.querySelector("[data-testid='inlineHeader-companyName'], [data-company-name]")) || null,
    description: txt(doc.querySelector("#jobDescriptionText, main")).slice(0, 30_000),
  }),
};
