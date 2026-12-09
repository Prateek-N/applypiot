import type { FieldDescriptor, FieldFill } from "@applypilot/shared";
import { describe, expect, it } from "vitest";
import { dataUrlToBuffer, signedFileUrl, verifyFileSignature } from "@/lib/blob";
import { decrypt, encrypt, isEncrypted, pairingCode, safeEqual, sha256 } from "@/lib/crypto";
import { findBannedPhrases, type GateInput, runGates } from "@/lib/gates";
import { extractJson } from "@/lib/llm/llm";
import { type FilterJob, type FilterPrefs, hardFilter } from "@/lib/matcher/filters";
import { decideQueue, type QueueInput } from "@/lib/matcher/queue";
import { scamCheck } from "@/lib/matcher/scam";
import { inWindow, randomGapMs, startOfLocalDay } from "@/lib/time";

const field = (o: Partial<FieldDescriptor> & { selector: string; label: string }): FieldDescriptor => ({
  type: "text",
  required: true,
  options: [],
  ...o,
});
const fill = (o: Partial<FieldFill> & { selector: string; value: FieldFill["value"] }): FieldFill => ({
  label: o.selector,
  confidence: 0.95,
  source: "profile",
  needs_human: false,
  sensitive: false,
  ...o,
});

function gateInput(over: Partial<GateInput> = {}): GateInput {
  return {
    fields: [
      field({ selector: "#a", label: "First name" }),
      field({ selector: "#b", label: "Why us?", type: "textarea" }),
    ],
    fills: [fill({ selector: "#a", value: "Ada" }), fill({ selector: "#b", value: "Because." })],
    blockedSensitiveIds: new Set(),
    unsupportedClaims: [],
    bannedPhrasesFound: [],
    coverLetterWords: null,
    score: 90,
    minScore: 75,
    scamFlag: false,
    atsType: "greenhouse",
    ...over,
  };
}

describe("quality gates", () => {
  it("passes a clean application", () => {
    expect(runGates(gateInput())).toEqual({ pass: true, reasons: [] });
  });

  it("fails on missing, low-confidence and needs-human required fields", () => {
    const r = runGates(
      gateInput({
        fields: [
          field({ selector: "#a", label: "A" }),
          field({ selector: "#b", label: "B" }),
          field({ selector: "#c", label: "C" }),
        ],
        fills: [
          fill({ selector: "#a", value: "" }),
          fill({ selector: "#b", value: "x", confidence: 0.5 }),
          fill({ selector: "#c", value: "x", needs_human: true }),
        ],
      }),
    );
    const all = r.reasons.join("\n");
    expect(r.pass).toBe(false);
    expect(all).toMatch(/no answer: "A"/);
    expect(all).toMatch(/Low confidence.*"B"/);
    expect(all).toMatch(/Needs my answer: "C"/);
  });

  it("blocks sensitive answers not marked auto_ok", () => {
    const r = runGates(
      gateInput({
        fills: [
          fill({ selector: "#a", value: "Ada" }),
          fill({ selector: "#b", value: "No", answer_id: "s1" }),
        ],
        blockedSensitiveIds: new Set(["s1"]),
      }),
    );
    expect(r.reasons.some((x) => x.startsWith("Sensitive answer"))).toBe(true);
  });

  it("checks claims, banned phrases, lengths, score, scam and ATS", () => {
    const r = runGates(
      gateInput({
        fills: [fill({ selector: "#a", value: "x".repeat(600) }), fill({ selector: "#b", value: "ok" })],
        unsupportedClaims: ["10 years of Rust"],
        bannedPhrasesFound: ["passionate"],
        coverLetterWords: 80,
        score: 60,
        scamFlag: true,
        atsType: "workday",
      }),
    );
    const all = r.reasons.join("\n");
    for (const re of [
      /Claim not in profile/,
      /Banned phrases/,
      /80 words/,
      /too long/,
      /below 75/,
      /scam/,
      /workday/,
    ]) {
      expect(all).toMatch(re);
    }
  });

  it("finds banned phrases as whole words, case-insensitively", () => {
    expect(
      findBannedPhrases("I am PASSIONATE about it. Synergy!", ["passionate", "synergy", "rock"]),
    ).toEqual(["passionate", "synergy"]);
    expect(findBannedPhrases("compassionate rocket", ["passionate", "rock"])).toEqual([]);
    expect(findBannedPhrases("a (team) player", ["(team)"])).toEqual(["(team)"]);
  });
});

const prefs: FilterPrefs = {
  titles: ["backend engineer"],
  locations: ["New York"],
  remote_ok: true,
  min_salary: 150_000,
  exclude_companies: ["Evil Corp"],
  exclude_keywords: ["clearance"],
};
const job = (o: Partial<FilterJob> = {}): FilterJob => ({
  company: "Acme",
  title: "Senior Backend Engineer",
  location: "New York, NY",
  remote: false,
  salary_min: null,
  salary_max: 200_000,
  description: "Build APIs",
  posted_at: new Date("2026-12-01"),
  ...o,
});
const NOW = new Date("2026-12-09T12:00:00Z");

describe("hard filters", () => {
  it("passes a matching job", () => expect(hardFilter(job(), prefs, NOW)).toBeNull());

  it.each([
    [{ company: "evil corp" }, "Excluded company"],
    [{ title: "Frontend Engineer" }, "Title does not match"],
    [{ description: "Requires TS clearance" }, "Excluded keyword: clearance"],
    [{ location: "Austin, TX" }, "Location does not match"],
    [{ salary_max: 100_000 }, "Salary below floor"],
    [{ posted_at: new Date("2026-11-01") }, "Posted more than 14 days ago"],
  ] as const)("rejects %o", (o, reason) => expect(hardFilter(job(o), prefs, NOW)).toBe(reason));

  it("accepts remote jobs anywhere only when remote_ok", () => {
    expect(hardFilter(job({ location: "Remote - US" }), prefs, NOW)).toBeNull();
    expect(hardFilter(job({ location: "Austin", remote: true }), { ...prefs, remote_ok: false }, NOW)).toBe(
      "Location does not match",
    );
  });
});

describe("queue decision", () => {
  const base: QueueInput = {
    ats_type: "lever",
    score: 85,
    scam_flag: false,
    min_score: 75,
    daily_cap: 15,
    auto_queued_today: 0,
    company_applications_30d: 0,
  };
  it("auto-queues good matches on supported ATS", () => expect(decideQueue(base).queue).toBe("auto"));
  it("drops weak matches", () =>
    expect(decideQueue({ ...base, score: 50 })).toMatchObject({ queue: "none", status: "found" }));
  it("sends near misses, scams, unsupported ATS, company limit and cap to review", () => {
    expect(decideQueue({ ...base, score: 70 }).queue).toBe("review");
    expect(decideQueue({ ...base, scam_flag: true }).queue).toBe("review");
    expect(decideQueue({ ...base, ats_type: "workday" }).reason).toMatch(/assisted-apply/);
    expect(decideQueue({ ...base, company_applications_30d: 2 }).queue).toBe("review");
    expect(decideQueue({ ...base, auto_queued_today: 15 }).reason).toMatch(/Daily cap/);
  });
});

describe("scam heuristics", () => {
  it("flags payment requests and chat-app contact", () => {
    const r = scamCheck({
      description: "You must pay a fee for training equipment. Contact us on Telegram to interview.",
      apply_url: "https://boards.greenhouse.io/acme/jobs/1",
      source: "greenhouse",
    });
    expect(r).toEqual(["Asks for payment", "Telegram/WhatsApp contact"]);
  });
  it("flags aggregator jobs with no website and an unknown ATS", () => {
    expect(
      scamCheck({ description: "", apply_url: "https://random.example/apply", source: "jsearch" }),
    ).toEqual(["No company website"]);
    expect(
      scamCheck({ description: "Normal job", apply_url: "https://jobs.lever.co/a/b", source: "jsearch" }),
    ).toEqual([]);
  });
});

describe("time windows", () => {
  it("handles windows crossing midnight in the user's time zone", () => {
    // 01:30 in New York (EST) = 06:30 UTC
    expect(inWindow(new Date("2026-12-09T06:30:00Z"), "23:00", "06:00", "America/New_York")).toBe(true);
    expect(inWindow(new Date("2026-12-09T15:00:00Z"), "23:00", "06:00", "America/New_York")).toBe(false);
    expect(inWindow(new Date("2026-12-09T15:00:00Z"), "09:00", "17:00", "America/New_York")).toBe(true);
    expect(inWindow(new Date(), "10:00", "10:00", "UTC")).toBe(false);
  });
  it("computes local midnight", () => {
    expect(startOfLocalDay(new Date("2026-12-09T03:00:00Z"), "America/New_York").toISOString()).toBe(
      "2026-12-08T05:00:00.000Z",
    );
  });
  it("draws gaps inside the range", () => {
    expect(randomGapMs(2, 6, () => 0)).toBe(120_000);
    expect(randomGapMs(2, 6, () => 1)).toBe(360_000);
  });
});

describe("crypto", () => {
  it("round-trips encryption with a random IV", () => {
    const a = encrypt("secret answer");
    expect(isEncrypted(a)).toBe(true);
    expect(a).not.toBe(encrypt("secret answer"));
    expect(decrypt(a)).toBe("secret answer");
  });
  it("detects tampering", () => {
    const a = encrypt("some secret text");
    const flipped = a.slice(0, -4) + (a.slice(-4, -3) === "A" ? "B" : "A") + a.slice(-3);
    expect(() => decrypt(flipped)).toThrow();
  });
  it("hashes and compares", () => {
    expect(sha256("a")).toHaveLength(64);
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(pairingCode()).toHaveLength(8);
  });
});

describe("signed file URLs", () => {
  it("verifies its own signature and rejects changes or expiry", () => {
    const u = new URL(signedFileUrl("resume", "r1", 60));
    const exp = u.searchParams.get("exp");
    const sig = u.searchParams.get("sig");
    expect(verifyFileSignature("resume", "r1", exp, sig)).toBe(true);
    expect(verifyFileSignature("resume", "r2", exp, sig)).toBe(false);
    expect(verifyFileSignature("screenshot", "r1", exp, sig)).toBe(false);
    expect(verifyFileSignature("resume", "r1", "1", sig)).toBe(false);
    expect(verifyFileSignature("resume", "r1", null, sig)).toBe(false);
  });
  it("parses data URLs", () => {
    expect(dataUrlToBuffer("data:image/png;base64,aGk=")).toMatchObject({ contentType: "image/png" });
    expect(dataUrlToBuffer("nope")).toBeNull();
  });
});

describe("extractJson", () => {
  it("reads fenced, bare and prefixed JSON", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('Sure! {"a":[1,2]} hope that helps')).toEqual({ a: [1, 2] });
    expect(extractJson("[1,2]")).toEqual([1, 2]);
    expect(() => extractJson("no json")).toThrow();
  });
});
