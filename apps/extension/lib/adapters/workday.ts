import { type Adapter, findButton, txt } from "./types";

const HINTS: Array<[RegExp, string]> = [
  [/legalNameSection_firstName|firstName/i, "first_name"],
  [/legalNameSection_lastName|lastName/i, "last_name"],
  [/email/i, "email"],
  [/phone-number|phoneNumber/i, "phone"],
  [/addressSection_city/i, "city"],
  [/countryDropdown|country/i, "country"],
  [/file-upload-input-ref|resume/i, "resume"],
  [/linkedin/i, "linkedin"],
];

/** Workday — assisted apply only, multi-page (F5.6). Never auto-submitted. */
export const workday: Adapter = {
  id: "workday",
  ats: "workday",
  canAutoSubmit: false,
  matches: (url) => /myworkdayjobs\.com$|myworkdaysite\.com$|(^|\.)workday\.com$/.test(url.hostname),
  formRoot: (doc) =>
    doc.querySelector(
      "[data-automation-id='applyFlowPage'], [data-automation-id='contentContainer'], main",
    ) ?? doc.body,
  submitButton: (doc) =>
    doc.querySelector<HTMLElement>("[data-automation-id='bottom-navigation-next-button']") ??
    findButton(doc, /^submit$/i),
  nextButton: (doc) =>
    doc.querySelector<HTMLElement>(
      "[data-automation-id='bottom-navigation-next-button'], [data-automation-id='pageFooterNextButton']",
    ) ?? findButton(doc, /save and continue|^next$/i),
  jobInfo: (doc) => ({
    title: txt(doc.querySelector("[data-automation-id='jobPostingHeader'], h2, h1")) || null,
    company: doc.title.split(/[-|]/).pop()?.trim() || null,
    description: txt(doc.querySelector("[data-automation-id='jobPostingDescription'], main")).slice(
      0,
      30_000,
    ),
  }),
  hint: (el) => {
    const id = `${el.getAttribute("data-automation-id") ?? ""} ${el.id}`;
    for (const [re, h] of HINTS) if (re.test(id)) return h;
    return null;
  },
};
