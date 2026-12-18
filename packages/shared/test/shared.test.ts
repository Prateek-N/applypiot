import { describe, expect, it } from "vitest";
import {
  categorize,
  coerceToOption,
  dedupeKey,
  detectAts,
  detectBlocker,
  EMPTY_PROFILE,
  looksLikeConfirmation,
  matchAnswerBank,
  matchProfileField,
  normalizeLabel,
  urlKey,
} from "../src";

describe("normalizeLabel", () => {
  it("strips markers, punctuation and filler", () => {
    expect(normalizeLabel("First Name *")).toBe("first name");
    expect(normalizeLabel("What is your LinkedIn Profile? (required)")).toBe("linkedin profile");
    expect(normalizeLabel("")).toBe("");
  });
});

describe("detectAts", () => {
  it.each([
    ["https://boards.greenhouse.io/acme/jobs/123", "greenhouse"],
    ["https://job-boards.greenhouse.io/acme/jobs/123", "greenhouse"],
    ["https://jobs.lever.co/acme/abc-123/apply", "lever"],
    ["https://jobs.ashbyhq.com/acme/uuid/application", "ashby"],
    ["https://acme.wd5.myworkdayjobs.com/en-US/careers/job/x", "workday"],
    ["https://careers-acme.icims.com/jobs/1/job", "icims"],
    ["https://www.linkedin.com/jobs/view/123", "linkedin"],
    ["https://www.indeed.com/viewjob?jk=1", "indeed"],
    ["https://acme.com/careers?gh_jid=42", "greenhouse"],
    ["mailto:jobs@acme.com", "email"],
    ["https://acme.com/careers", "other"],
  ])("%s → %s", (url, ats) => {
    expect(detectAts(url)).toBe(ats);
  });
});

describe("dedupe", () => {
  it("normalizes company suffixes and case", () => {
    expect(dedupeKey("Acme, Inc.", "Senior Engineer", "Remote")).toBe(
      dedupeKey("acme", "senior engineer", "remote"),
    );
  });
  it("normalizes apply URLs", () => {
    expect(urlKey("https://www.jobs.lever.co/acme/1/?utm=x#top")).toBe("jobs.lever.co/acme/1");
  });
});

describe("matchProfileField", () => {
  const profile = {
    ...EMPTY_PROFILE,
    contact: {
      ...EMPTY_PROFILE.contact,
      first_name: "Ada",
      last_name: "Lovelace",
      email: "ada@example.com",
      location: "Gurugram, India",
    },
    links: { ...EMPTY_PROFILE.links, linkedin: "https://linkedin.com/in/ada" },
    experience: [
      { title: "AI Engineer", company: "Acme", current: true, highlights: [] },
    ],
  };
  const f = (label: string, extra: object = {}) => ({
    selector: "#x",
    label,
    type: "text" as const,
    required: true,
    options: [],
    ...extra,
  });
  it("matches by label", () => {
    expect(matchProfileField(f("First Name"), profile)?.value).toBe("Ada");
    expect(matchProfileField(f("Email"), profile)?.value).toBe("ada@example.com");
    expect(matchProfileField(f("LinkedIn Profile"), profile)?.value).toBe("https://linkedin.com/in/ada");
  });
  it("matches by autocomplete", () => {
    expect(matchProfileField(f("Given", { autocomplete: "family-name" }), profile)?.value).toBe("Lovelace");
  });
  it("returns null for unknown or empty", () => {
    expect(matchProfileField(f("Phone"), profile)).toBeNull();
    expect(matchProfileField(f("Why do you want to work here?"), profile)).toBeNull();
  });
  it("matches real-world label variants", () => {
    // location with extra words / Indian phrasing
    expect(matchProfileField(f("What is your current location? (city and country)"), profile)?.value).toBe(
      "Gurugram, India",
    );
    expect(matchProfileField(f("Present location"), profile)?.value).toBe("Gurugram, India");
    // current company / title / designation
    expect(matchProfileField(f("Current Company"), profile)?.value).toBe("Acme");
    expect(matchProfileField(f("Current Designation"), profile)?.value).toBe("AI Engineer");
    expect(matchProfileField(f("Current Role"), profile)?.value).toBe("AI Engineer");
  });
  it("does not mistake relocation for location", () => {
    expect(matchProfileField(f("Are you willing to relocate?"), profile)).toBeNull();
  });
});

describe("matchAnswerBank", () => {
  const bank = [
    {
      id: "1",
      canonical_question: "Are you legally authorized to work in the United States?",
      aliases: ["Work authorization"],
    },
    { id: "2", canonical_question: "Will you now or in the future require sponsorship?", aliases: [] },
  ];
  it("finds exact and alias matches", () => {
    expect(matchAnswerBank("Work Authorization *", bank)?.entry.id).toBe("1");
    expect(
      matchAnswerBank("Are you legally authorized to work in the United States?", bank)?.confidence,
    ).toBe(1);
  });
  it("finds fuzzy matches below 1", () => {
    const m = matchAnswerBank("Will you now or in the future require visa sponsorship?", bank);
    expect(m?.entry.id).toBe("2");
    expect(m!.confidence).toBeLessThan(1);
  });
  it("returns null when unrelated", () => {
    expect(matchAnswerBank("Favourite colour", bank)).toBeNull();
  });
});

describe("coerceToOption", () => {
  it("maps yes/no and decline answers", () => {
    expect(coerceToOption("Yes", ["Yes", "No"])).toBe("Yes");
    expect(coerceToOption("no", ["Yes, I will", "No, I will not"])).toBe("No, I will not");
    expect(coerceToOption("Prefer not to say", ["Male", "Female", "I don't wish to answer"])).toBe(
      "I don't wish to answer",
    );
    expect(coerceToOption("Banana", ["Yes", "No"])).toBeNull();
  });
});

describe("categorize", () => {
  it("flags legal and salary questions", () => {
    expect(categorize("Have you ever been convicted of a felony?")).toBe("legal");
    expect(categorize("Do you hold an active security clearance?")).toBe("legal");
    expect(categorize("What are your salary expectations?")).toBe("salary");
    expect(categorize("Gender")).toBe("eeo");
    expect(categorize("Will you require sponsorship?")).toBe("work_auth");
  });
});

describe("confirmation and blockers", () => {
  it("detects success text", () => {
    expect(looksLikeConfirmation("Thank you for applying to Acme!")).toBe(true);
    expect(looksLikeConfirmation("Your application has been submitted.")).toBe(true);
    expect(looksLikeConfirmation("Apply for this job")).toBe(false);
  });
  it("detects blockers", () => {
    expect(detectBlocker('<div class="g-recaptcha"></div>')).toBe("captcha");
    expect(detectBlocker("Sign in to continue")).toBe("login_wall");
    expect(detectBlocker("Apply now")).toBeNull();
  });
});
