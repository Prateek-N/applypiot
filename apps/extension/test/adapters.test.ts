import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  EMPTY_PROFILE,
  type FieldFill,
  type FillPlanRequest,
  type FillPlanResponse,
  matchProfileField,
} from "@applypilot/shared";
import { beforeEach, describe, expect, it } from "vitest";
import { pickAdapter } from "../lib/adapters/generic";
import { visibleBlocker } from "../lib/blockers";
import { type Bridge, finalAnswers, learnedAnswers, missingRequired, runFill } from "../lib/engine";
import { extractFields } from "../lib/extract";
import { fillField, readValue } from "../lib/fill";

const fixture = (name: string) => readFileSync(join(import.meta.dirname, "fixtures", `${name}.html`), "utf8");

function load(name: string) {
  const html = fixture(name);
  const doc = new DOMParser().parseFromString(html, "text/html");
  document.head.innerHTML = doc.head.innerHTML;
  document.body.innerHTML = doc.body.innerHTML;
}

const URLS = {
  greenhouse: "https://job-boards.greenhouse.io/acme/jobs/123",
  lever: "https://jobs.lever.co/acme/abc/apply",
  ashby: "https://jobs.ashbyhq.com/acme/uuid/application",
  linkedin: "https://www.linkedin.com/jobs/view/1",
};

const profile = {
  ...EMPTY_PROFILE,
  contact: {
    ...EMPTY_PROFILE.contact,
    first_name: "Ada",
    last_name: "Lovelace",
    email: "ada@example.com",
    phone: "+1 555 0100",
  },
  links: {
    ...EMPTY_PROFILE.links,
    linkedin: "https://linkedin.com/in/ada",
    github: "https://github.com/ada",
  },
  experience: [{ company: "Analytical Engines", title: "Engineer", current: true, highlights: [] }],
};

/** A fake backend: profile matches only, so we test the page side deterministically. */
function fakeBridge(extra: Record<string, FieldFill["value"]> = {}): Bridge & { last?: FillPlanRequest } {
  const bridge: Bridge & { last?: FillPlanRequest } = {
    async plan(req) {
      bridge.last = req;
      const fields: FieldFill[] = req.fields.map((f) => {
        const m = matchProfileField(f, profile);
        const byLabel = Object.entries(extra).find(([k]) => f.label.toLowerCase().includes(k.toLowerCase()));
        const isResume = f.type === "file" && /resume|cv/i.test(f.label + (f.hint ?? ""));
        const value = isResume ? "resume.pdf" : m ? m.value : byLabel ? byLabel[1] : null;
        return {
          selector: f.selector,
          label: f.label,
          value,
          confidence: value === null ? 0 : 0.98,
          source: isResume ? "resume" : m ? "profile" : byLabel ? "answer_bank" : "none",
          needs_human: value === null,
          sensitive: false,
          answer_id: null,
          note: null,
        };
      });
      const res: FillPlanResponse = {
        job_id: "00000000-0000-4000-8000-000000000001",
        fields,
        resume: {
          version_id: "00000000-0000-4000-8000-000000000002",
          url: "http://localhost:3000/api/files/resume/x",
          filename: "resume.pdf",
          label: "Main",
        },
        cover_letter: "Hello Acme team,\n\nI build payment APIs.\n\nBest,\nAda",
        gates: { pass: true, reasons: [] },
        submit_allowed: false,
      };
      return res;
    },
    async fetchFile() {
      return { b64: btoa("%PDF-1.4 fake"), type: "application/pdf" };
    },
  };
  return bridge;
}

describe("greenhouse adapter", () => {
  beforeEach(() => load("greenhouse"));

  it("is picked by URL and can auto-submit", () => {
    const a = pickAdapter(document, URLS.greenhouse);
    expect(a.id).toBe("greenhouse");
    expect(a.canAutoSubmit).toBe(true);
    expect(a.submitButton(document)?.id).toBe("submit_app");
  });

  it("extracts every field with labels, types, required flags and options", () => {
    const a = pickAdapter(document, URLS.greenhouse);
    const fields = extractFields(a.formRoot(document)!, { hint: a.hint });
    const by = (l: string) => fields.find((f) => f.label.toLowerCase().startsWith(l.toLowerCase()));
    expect(fields.map((f) => f.type)).not.toContain(undefined);
    expect(by("First Name")).toMatchObject({
      type: "text",
      required: true,
      hint: "first_name",
      selector: "#first_name",
    });
    expect(by("Email")).toMatchObject({ type: "email", required: true });
    expect(by("Phone")).toMatchObject({ type: "tel", required: false });
    expect(by("Resume")).toMatchObject({ type: "file", required: true, hint: "resume" });
    expect(by("Cover Letter")).toMatchObject({ type: "textarea", hint: "cover_letter" });
    expect(by("Are you legally authorized")).toMatchObject({
      type: "select",
      required: true,
      options: ["Yes", "No"],
    });
    expect(by("Why do you want")).toMatchObject({ type: "textarea", maxlength: 1000 });
    expect(by("Gender")).toMatchObject({
      type: "radio",
      options: ["Male", "Female", "I don't wish to answer"],
    });
    // hidden inputs and the submit button are ignored
    expect(fields.find((f) => f.name === "authenticity_token")).toBeUndefined();
    expect(fields).toHaveLength(12);
  });

  it("fills, attaches the resume, highlights unknowns and logs final values", async () => {
    const a = pickAdapter(document, URLS.greenhouse);
    const bridge = fakeBridge({
      "legally authorized": "Yes",
      sponsorship: "No",
      gender: "I don't wish to answer",
    });
    const s = await runFill(document, a, bridge, { mode: "assist" });
    expect(bridge.last?.ats_type).toBe("greenhouse");
    expect(bridge.last?.job_title).toBe("Senior Backend Engineer");
    expect((document.querySelector("#first_name") as HTMLInputElement).value).toBe("Ada");
    expect((document.querySelector("#email") as HTMLInputElement).value).toBe("ada@example.com");
    expect((document.querySelector("#question_1") as HTMLInputElement).value).toBe(
      "https://linkedin.com/in/ada",
    );
    expect((document.querySelector("#question_2") as HTMLSelectElement).selectedOptions[0]?.text).toBe("Yes");
    expect((document.querySelector("#question_3") as HTMLSelectElement).selectedOptions[0]?.text).toBe("No");
    expect((document.querySelector("#resume") as HTMLInputElement).files?.[0]?.name).toBe("resume.pdf");
    expect(s.resumeAttached).toBe(true);
    const checked = document.querySelector<HTMLInputElement>("input[name=gender]:checked");
    expect(checked?.value).toBe("x");
    // Felony question was not answered → highlighted yellow, not guessed.
    const felony = document.querySelector<HTMLElement>("#question_5")!;
    expect(felony.getAttribute("data-applypilot-mark")).toBe("1");
    expect(felony.style.outline).toContain("3px");
    expect(missingRequired(document, s)).toEqual([]);
    const answers = finalAnswers(document, s);
    expect(answers.find((x) => x.label.startsWith("First Name"))?.value).toBe("Ada");
  });

  it("learns answers I typed into unknown fields", async () => {
    const a = pickAdapter(document, URLS.greenhouse);
    const s = await runFill(document, a, fakeBridge(), { mode: "assist" });
    const sel = document.querySelector<HTMLSelectElement>("#question_2")!;
    sel.value = "1";
    const learned = learnedAnswers(document, s);
    expect(learned).toContainEqual({
      question: expect.stringContaining("legally authorized"),
      answer: "Yes",
    });
  });
});

describe("lever adapter", () => {
  beforeEach(() => load("lever"));

  it("extracts wrapped labels and custom questions", () => {
    const a = pickAdapter(document, URLS.lever);
    expect(a.id).toBe("lever");
    const fields = extractFields(a.formRoot(document)!, { hint: a.hint });
    const by = (l: string) => fields.find((f) => f.label.toLowerCase().startsWith(l.toLowerCase()));
    expect(by("Full name")).toMatchObject({ hint: "full_name", required: true });
    expect(by("Current company")).toMatchObject({ hint: "current_company" });
    expect(by("LinkedIn")).toMatchObject({ hint: "linkedin" });
    expect(by("Resume")).toMatchObject({ type: "file", hint: "resume" });
    expect(by("How many years of Kubernetes")).toMatchObject({ type: "text", required: true });
    expect(by("Are you open to working")).toMatchObject({
      type: "radio",
      options: ["Yes", "No"],
      required: true,
    });
    expect(by("Additional information")).toMatchObject({ type: "textarea", hint: "cover_letter" });
    expect(a.submitButton(document)?.id).toBe("btn-submit");
  });

  it("fills full name from the profile and radio questions", async () => {
    const a = pickAdapter(document, URLS.lever);
    await runFill(document, a, fakeBridge({ "open to working": "Yes", kubernetes: "4" }), { mode: "auto" });
    expect((document.querySelector("input[name=name]") as HTMLInputElement).value).toBe("Ada Lovelace");
    expect((document.querySelector("input[name=org]") as HTMLInputElement).value).toBe("Analytical Engines");
    expect(document.querySelector<HTMLInputElement>("input[name='cards[abc][field1]']:checked")?.value).toBe(
      "Yes",
    );
    expect((document.querySelector("input[name='cards[abc][field0]']") as HTMLInputElement).value).toBe("4");
  });
});

describe("ashby adapter", () => {
  beforeEach(() => load("ashby"));

  it("handles system fields and Yes/No button groups", async () => {
    const a = pickAdapter(document, URLS.ashby);
    expect(a.id).toBe("ashby");
    const fields = extractFields(a.formRoot(document)!, { hint: a.hint });
    const yesno = fields.find((f) => f.hint === "button_group");
    expect(yesno).toMatchObject({
      type: "radio",
      options: ["Yes", "No"],
      label: expect.stringContaining("legally authorized"),
    });
    expect(fields.find((f) => f.hint === "full_name")).toBeTruthy();

    let clicked = "";
    for (const b of Array.from(document.querySelectorAll("._yesno_abc button"))) {
      b.addEventListener("click", () => {
        clicked = b.textContent ?? "";
      });
    }
    const res = await fillField(document, yesno!, {
      selector: yesno!.selector,
      label: yesno!.label,
      value: "Yes",
      confidence: 1,
      source: "answer_bank",
      needs_human: false,
      sensitive: false,
    });
    expect(res.ok).toBe(true);
    expect(clicked).toBe("Yes");
  });
});

describe("linkedin adapter", () => {
  beforeEach(() => load("linkedin"));

  it("fills Easy Apply but never auto-submits", async () => {
    const a = pickAdapter(document, URLS.linkedin);
    expect(a.id).toBe("linkedin");
    expect(a.canAutoSubmit).toBe(false);
    await runFill(document, a, fakeBridge(), { mode: "assist" });
    expect((document.querySelector("#li-first") as HTMLInputElement).value).toBe("Ada");
    expect(
      readValue(document, {
        selector: "#li-email",
        type: "select",
        label: "Email",
        required: true,
        options: [],
      }),
    ).toBe("ada@example.com");
  });
});

describe("blockers", () => {
  it("ignores invisible captcha scripts but flags login walls", () => {
    document.body.innerHTML = `<div class="g-recaptcha" data-size="invisible"></div><form><input type="text"></form>`;
    expect(visibleBlocker(document)).toBeNull();
    document.body.innerHTML = `<form><input type="password"></form>`;
    expect(visibleBlocker(document)).toBe("login_wall");
  });
});
