import { type Adapter, findButton, metaContent, txt } from "./types";

const HINTS: Record<string, string> = {
  first_name: "first_name",
  last_name: "last_name",
  preferred_name: "preferred_name",
  email: "email",
  phone: "phone",
  resume: "resume",
  cover_letter: "cover_letter",
};

/** Greenhouse hosted boards (boards.greenhouse.io, job-boards.greenhouse.io) and embedded ?gh_jid= forms. */
export const greenhouse: Adapter = {
  id: "greenhouse",
  ats: "greenhouse",
  canAutoSubmit: true,
  matches: (url, doc) =>
    /greenhouse\.io$/.test(url.hostname) ||
    /[?&]gh_jid=/.test(url.search) ||
    Boolean(doc.querySelector("#application_form, form#application-form[action*=greenhouse]")),
  formRoot: (doc) =>
    doc.querySelector(
      "#application-form, #application_form, form[action*='greenhouse'], .application--form, #application",
    ) ?? doc.querySelector("form"),
  submitButton: (doc) =>
    doc.querySelector<HTMLElement>("#submit_app, button[type=submit].btn--pill, button[type=submit]") ??
    findButton(doc, /submit application|^submit$/i),
  jobInfo: (doc) => ({
    title:
      txt(doc.querySelector(".job__title h1, h1.app-title, .app-title, h1")) || metaContent(doc, "og:title"),
    company:
      txt(doc.querySelector(".company-name, .job__header .company, span.company-name")).replace(
        /^at\s+/i,
        "",
      ) || metaContent(doc, "og:site_name"),
    description: txt(doc.querySelector(".job__description, #content, .job-post, main")).slice(0, 30_000),
  }),
  hint: (el) => {
    const id = el.getAttribute("id") ?? "";
    if (HINTS[id]) return HINTS[id]!;
    if ((el as HTMLInputElement).type === "file") {
      if (/resume|cv/i.test(id + (el.getAttribute("name") ?? ""))) return "resume";
      if (/cover/i.test(id + (el.getAttribute("name") ?? ""))) return "cover_letter";
    }
    if (/cover_letter_text/.test(id)) return "cover_letter";
    return null;
  },
};
