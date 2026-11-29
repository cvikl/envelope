import { describe, expect, it } from "vitest";
import { courtDecision } from "../src/core/court";
import { daysBetween, findDates } from "../src/core/dates";
import { buildPacket, decide } from "../src/core/decide";
import type { Extraction } from "../src/core/extraction";
import { gate, resolvePublisher } from "../src/core/grounding";
import { checkPacket, scanRequest } from "../src/core/guard";
import { numberLines, chunkLines } from "../src/core/lines";
import { DEFAULT_POLICY, tighten } from "../src/core/policy";
import { reminderIcs } from "../src/core/reminder";
import { rulesRead } from "../src/core/rules-reader";
import { PACKET_KEYS, USER_GOALS } from "../src/core/schema";
import { assembleLetter, EMPTY_DETAILS, letterToText, TEMPLATES } from "../src/core/templates";
import { explainUser, EXPLAIN_SYSTEM, OPTION_SYSTEM, CHIP_SYSTEM, chipUser, optionUser } from "../src/core/prompts";
import { buildLetters } from "../src/samples/letters";
import { refusedWording } from "../src/core/wording";
import { markPrivate } from "../src/core/privacy";

const TODAY = "2026-11-29";
const L = (texts: string[]) => numberLines(texts.map((text) => ({ text })));

const MODEL_NOTICE = L([
  "North South Group is a debt collector. We are trying to collect a debt that you owe to Bank of Rockville.",
  "As of January 2, 2026, you owed: $2,234.56",
  "You were charged this amount in interest: + $75.00",
  "You were charged this amount in fees: + $25.00",
  "You paid or were credited this amount toward the debt: - $50.00",
  "Total amount of the debt now: $2,284.56",
  "Call or write to us by December 22, 2026, to dispute all or part of the debt.",
]);

const nanoLike = (over: Partial<Extraction> = {}): Extraction => ({
  classify: { letter_type: "VALIDATION_NOTICE", debt_category: "CREDIT_CARD", court_signal_lines: [] },
  deadline: { kind: "PRINTED_DATE", line: 7, date_as_printed: "December 22, 2026" },
  checklist: {
    items: [
      { item: "COLLECTOR_NAME", state: "FOUND", line: 1 },
      { item: "CREDITOR_NAME", state: "FOUND", line: 1 },
      { item: "ITEMIZATION_DATE", state: "FOUND", line: 2 },
      { item: "AMOUNT_ON_ITEMIZATION_DATE", state: "FOUND", line: 2 },
      { item: "INTEREST_SINCE_ITEMIZATION", state: "FOUND", line: 3 },
      { item: "FEES_SINCE_ITEMIZATION", state: "FOUND", line: 4 },
      { item: "PAYMENTS_SINCE_ITEMIZATION", state: "FOUND", line: 5 },
      { item: "CURRENT_AMOUNT", state: "FOUND", line: 6 },
      { item: "DISPUTE_END_DATE", state: "FOUND", line: 7 },
    ],
  },
  parties: { collector_line: 1, creditor_line: 1, current_amount_line: 6, reference_line: null },
  ...over,
});

describe("dates", () => {
  it("reads US formats and rejects impossible dates", () => {
    expect(findDates("by August 28, 2020, to dispute").map((d) => d.iso)).toEqual(["2020-08-28"]);
    expect(findDates("dispute by 12/28/2026").map((d) => d.iso)).toEqual(["2026-12-28"]);
    expect(findDates("February 30, 2026")).toEqual([]);
    expect(daysBetween("2026-11-29", "2026-12-22")).toBe(23);
  });
});

describe("plain code decides", () => {
  it("confirms a printed date only on the referenced line", () => {
    const f = decide(nanoLike(), MODEL_NOTICE, TODAY, "gemini-nano");
    expect(f.deadline.status).toBe("CONFIRMED");
    expect(f.deadline.daysLeft).toBe(23);
    expect(f.deadline.line).toBe(7);
  });
  it("a line that does not exist becomes Needs review, never a guess", () => {
    const f = decide(nanoLike({ deadline: { kind: "PRINTED_DATE", line: 99, date_as_printed: "December 22, 2026" } }), MODEL_NOTICE, TODAY, "gemini-nano");
    expect(f.deadline.status).toBe("NEEDS_REVIEW");
    expect(f.deadline.iso).toBeNull();
  });
  it("a date the model invents is refused", () => {
    const f = decide(nanoLike({ deadline: { kind: "PRINTED_DATE", line: 7, date_as_printed: "January 5, 2027" } }), MODEL_NOTICE, TODAY, "gemini-nano");
    expect(f.deadline.status).toBe("NEEDS_REVIEW");
  });
  it("a fact on a line without the right content is unresolved", () => {
    const ex = nanoLike();
    ex.checklist.items[3] = { item: "AMOUNT_ON_ITEMIZATION_DATE", state: "FOUND", line: 7 };
    const f = decide(ex, MODEL_NOTICE, TODAY, "gemini-nano");
    const it = f.items.find((i) => i.item === "AMOUNT_ON_ITEMIZATION_DATE")!;
    // line 7 has no money amount and line 8 does not exist
    expect(it.state).toBe("UNRESOLVED");
    expect(it.needsReview).toBe(true);
  });
  it("flags a past date and an implausible one", () => {
    expect(decide(nanoLike(), MODEL_NOTICE, "2027-01-10", "gemini-nano").deadline.flag).toBe("past");
    const far = decide(nanoLike(), MODEL_NOTICE, "2026-09-01", "gemini-nano").deadline;
    expect(far.flag).toBe("implausible");
    expect(far.status).toBe("NEEDS_REVIEW");
  });
});

describe("packet and guard", () => {
  const f = decide(nanoLike(), MODEL_NOTICE, TODAY, "gemini-nano");
  const p = buildPacket(f, "NOT_MY_DEBT");
  it("the packet holds only allowed keys, codes, booleans and bounded numbers", () => {
    expect(Object.keys(p).sort()).toEqual([...PACKET_KEYS].sort());
    expect(checkPacket(p).ok).toBe(true);
    for (const [k, v] of Object.entries(p)) {
      if (k === "not_found") expect(Array.isArray(v)).toBe(true);
      else expect(["string", "boolean", "number"].includes(typeof v) || v === null).toBe(true);
    }
  });
  it("drops invented fields and refuses free text in a code field", () => {
    const g = checkPacket({ ...p, collector: "North South Group" });
    expect(g.ok).toBe(true);
    expect(g.dropped).toEqual(["collector"]);
    expect(g.packet).not.toHaveProperty("collector");
    expect(checkPacket({ ...p, debt_category: "Jordan Sample" }).ok).toBe(false);
    expect(checkPacket({ ...p, days_remaining: 61 }).ok).toBe(false);
    expect(checkPacket({ ...p, days_remaining: 2.5 }).ok).toBe(false);
    expect(checkPacket({ ...p, not_found: ["CURRENT_AMOUNT", "CURRENT_AMOUNT"] }).ok).toBe(false);
    expect(checkPacket({ ...p, window_open: true, days_remaining: null }).ok).toBe(false);
  });
  const secrets = { savedDetails: ["Jordan A. Sample", "417 Linden Avenue, Apt 3B", "ACCT 4417-2290-118"], letterLines: MODEL_NOTICE.map((l) => l.text) };
  it("the fixed instructions plus the packet pass the scan", () => {
    for (const body of [EXPLAIN_SYSTEM + explainUser(p), OPTION_SYSTEM + optionUser(p, "NOT_MY_DEBT"), CHIP_SYSTEM + chipUser(p, "HOW_DO_I_SEND_THIS")]) {
      expect(scanRequest(body, secrets)).toEqual([]);
    }
  });
  it("canaries in altered formats are caught", () => {
    const leaks = [
      "jordan  a.  SAMPLE",
      "J. Sample lives at 417 linden ave",
      "account 2290",
      "4417 2290 118",
      "call 555-201-7788",
      "write to j.sample@example.org",
      "you owe $2,284.56",
      "Call or write to us by December 22, 2026, to dispute all or part of the debt.",
      "ref 58434512",
    ];
    for (const leak of leaks) expect(scanRequest(EXPLAIN_SYSTEM + leak, secrets).length, leak).toBeGreaterThan(0);
  });
});

describe("court stop", () => {
  it("stops on a summons with a case number", () => {
    const c = courtDecision(L(["SUPERIOR COURT OF THE STATE OF CALIFORNIA, COUNTY OF FRESNO", "Harbor Point Recovery LLC, Plaintiff, Case No. CV-2026-4411", "SUMMONS"]));
    expect(c.state).toBe("STOP");
  });
  it("does not stop a letter that only mentions possible legal action", () => {
    expect(courtDecision(L(["If this account is not resolved, our client may consider legal action. No lawsuit has been filed.", "We look forward to hearing from you."])).state).toBe("CLEAR");
  });
  it("the model alone never stops: a model-flagged line without a deterministic signal does nothing", () => {
    expect(courtDecision(L(["Your balance is past due."]), [1]).state).toBe("CLEAR");
  });
  it("one weak signal asks for review", () => {
    expect(courtDecision(L(["Defendant copy retained by our office."])).state).toBe("REVIEW");
  });
});

describe("reply letters", () => {
  it("every goal has a CFPB template and assembly uses only the goal and local details", () => {
    for (const g of USER_GOALS) {
      const a = assembleLetter(g, { ...EMPTY_DETAILS, yourName: "Jordan A. Sample", collectorName: "North South Group" });
      expect(a.basedOn).toContain(TEMPLATES[g].file);
      expect(letterToText(a)).toContain("Jordan A. Sample");
    }
    expect(assembleLetter.length).toBe(2);
  });
  it("no model phrase can reach the letter: the wording equals the CFPB template", () => {
    const a = assembleLetter("NOT_MY_DEBT", { ...EMPTY_DETAILS, contactMethod: "mail", contactDate: "November 20, 2026", debtDescription: "a credit card debt" });
    expect(a.paragraphs[0]).toBe(
      "I am responding to your contact about collecting a debt. You contacted me by mail, on November 20, 2026 and identified the debt as a credit card debt. I do not have any responsibility for the debt you’re trying to collect.",
    );
    const cloudText = "Gemini says: you do not owe this.";
    expect(letterToText(a)).not.toContain(cloudText);
    expect(a.unfilled).toContain("Your name");
  });
});

describe("grounding gate", () => {
  const answer = "A collector must stop collecting a disputed amount until it verifies the debt. Some blogs say you can ignore the letter.";
  const meta = {
    groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "consumerfinance.gov" } }, { web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/def", title: "debtblog.example" } }],
    groundingSupports: [
      { segment: { text: "A collector must stop collecting a disputed amount until it verifies the debt." }, groundingChunkIndices: [0] },
      { segment: { text: "Some blogs say you can ignore the letter." }, groundingChunkIndices: [1] },
    ],
  };
  it("only segments resting on an approved publisher are operative", () => {
    const g = gate(answer, meta, TODAY);
    expect(g.status).toBe("ok");
    expect(g.operative.map((s) => s.text)).toEqual(["A collector must stop collecting a disputed amount until it verifies the debt."]);
    expect(g.general.map((s) => s.text)).toContain("Some blogs say you can ignore the letter.");
  });
  it("a redirect URI is never taken as the publisher", () => {
    expect(resolvePublisher({ web: { uri: "https://vertexaisearch.cloud.google.com/x", title: "Some title" } })).toBeNull();
    expect(resolvePublisher({ web: { uri: "https://www.consumerfinance.gov/ask-cfpb/x", title: "x" } })).toBe("consumerfinance.gov");
  });
  it("no grounding means the deterministic panel carries the content", () => {
    expect(gate(answer, undefined, TODAY).status).toBe("no-grounding");
    expect(gate(answer, { ...meta, groundingChunks: [meta.groundingChunks[1], meta.groundingChunks[1]] }, TODAY).status).toBe("no-approved-source");
  });
});

describe("remote config can only tighten", () => {
  it("switches off, never on; models only from the compiled list", () => {
    const off = tighten({ ...DEFAULT_POLICY, chipsCloudFallback: false }, { chips_cloud_fallback: "true", cloud_enabled: "false", cloud_model: "some-other-model", extra_field: "x" });
    expect(off.chipsCloudFallback).toBe(false);
    expect(off.cloudEnabled).toBe(false);
    expect(off.cloudModel).toBe(DEFAULT_POLICY.cloudModel);
    expect(off).not.toHaveProperty("extra_field");
    expect(tighten(DEFAULT_POLICY, { emergency_off: "true" }).cloudEnabled).toBe(false);
  });
});

describe("misc", () => {
  it("calendar reminder carries no identity", () => {
    const ics = reminderIcs("2026-12-22", new Date("2026-11-29T01:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20261215");
    expect(ics).not.toMatch(/\$|@[a-z]/i);
  });
  it("lines are chunked under the budget", () => {
    const many = L(Array.from({ length: 200 }, (_, i) => `line ${i} with some words in it to take space`));
    const chunks = chunkLines(many, 500);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.flat().length).toBe(200);
  });
  it("the sample set has the asked shape", () => {
    const ls = buildLetters(TODAY);
    const v = ls.filter((l) => l.kind === "validation");
    expect(v.length).toBe(30);
    expect(v.filter((l) => l.truth.deadlineStyle === "prose").length).toBeGreaterThanOrEqual(10);
    expect(ls.filter((l) => l.kind === "court").length).toBe(15);
    expect(ls.filter((l) => l.kind === "confusing").length).toBe(15);
  });
  it("the rules-only reader runs on the same lines", () => {
    const r = rulesRead(MODEL_NOTICE);
    expect(r.deadline.kind).toBe("PRINTED_DATE");
    expect(r.deadline.line).toBe(7);
  });
});

describe("wording rules and privacy marking", () => {
  it("refuses legal conclusions in model text", () => {
    for (const t of ["You don't owe this debt.", "This notice is invalid.", "The debt is time-barred.", "I recommend paying now.", "The letter appears non-compliant."]) expect(refusedWording(t), t).not.toBeNull();
    for (const t of ["You can ask the collector for verification in writing.", "The CFPB has sample letters you can use."]) expect(refusedWording(t), t).toBeNull();
  });
  it("marks names, addresses, numbers and amounts on the letter, and the guard sees them", () => {
    const lines = L(["Harbor Point Recovery LLC   To: Jordan A. Sample", "P.O. Box 4410   417 Linden Avenue, Apt 3B", "Tempe, AZ 85280   Dayton, OH 45402", "(800) 555-0100   Reference: 984-505", "Total amount of the debt now: $2,540.00"]);
    const marked = markPrivate(lines).map((m) => m.value);
    expect(marked).toContain("984-505");
    expect(marked).toContain("$2,540.00");
    expect(marked.some((v) => v.includes("Jordan A. Sample"))).toBe(true);
    expect(scanRequest(`${EXPLAIN_SYSTEM} ref 984-505`, { savedDetails: marked, letterLines: [] }).length).toBeGreaterThan(0);
    expect(scanRequest(`${EXPLAIN_SYSTEM} Jordan`, { savedDetails: marked, letterLines: [] }).length).toBeGreaterThan(0);
  });
  it("a validation notice with no deadline found is Needs review, not 'none'", () => {
    const f = decide(nanoLike({ deadline: { kind: "NONE", line: null, date_as_printed: null } }), MODEL_NOTICE, TODAY, "gemini-nano");
    expect(f.deadline.status).toBe("NEEDS_REVIEW");
  });
  it("a summons alone stops; a model-flagged line with a deterministic signal stops", () => {
    expect(courtDecision(L(["SUMMONS"])).state).toBe("STOP");
    expect(courtDecision(L(["Defendant copy retained by our office."]), [1]).state).toBe("STOP");
  });
});
