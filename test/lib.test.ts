// Tests for the layers around the core: court lines, the grounding gate, the wording
// rules, privacy marking, the network-boundary scan, the reminder and the extended letter set.
import { describe, expect, it } from "vitest";
import { courtDecision } from "../src/lib/courtLines";
import { gate, resolvePublisher } from "../src/lib/grounding";
import { scanRequest } from "../src/lib/requestScan";
import { numberLines } from "../src/lib/lines";
import { reminderIcs } from "../src/lib/reminder";
import { refusedWording } from "../src/lib/wording";
import { markPrivate } from "../src/lib/privacy";
import { findDates } from "../src/lib/findDates";
import { buildLetters } from "../src/samples/letters";
import { cloudPrompt } from "../src/core/prompts";

const TODAY = "2026-11-29";
const L = (texts: string[]) => numberLines(texts.map((text) => ({ text })));
const BODY = cloudPrompt('{"notice_type":"VALIDATION_NOTICE","window_open":true,"days_remaining":23,"items_not_found":["ITEMIZATION"],"debt_category":"MEDICAL","user_goal":"DO_NOT_RECOGNISE"}');

describe("court lines (a stricter layer beside courtSignals)", () => {
  it("stops on a summons with a case number", () => expect(courtDecision(L(["SUPERIOR COURT OF THE STATE OF CALIFORNIA, COUNTY OF FRESNO", "Harbor Point Recovery LLC, Plaintiff, Case No. CV-2026-4411", "SUMMONS"])).state).toBe("STOP"));
  it("a summons alone stops", () => expect(courtDecision(L(["SUMMONS"])).state).toBe("STOP"));
  it("does not stop a letter that only mentions possible legal action", () => expect(courtDecision(L(["If this account is not resolved, our client may consider legal action. No lawsuit has been filed."])).state).toBe("CLEAR"));
  it("one weak signal asks for review", () => expect(courtDecision(L(["Defendant copy retained by our office."])).state).toBe("REVIEW"));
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
  });
  it("a redirect URI is never taken as the publisher", () => {
    expect(resolvePublisher({ web: { uri: "https://vertexaisearch.cloud.google.com/x", title: "Some title" } })).toBeNull();
    expect(resolvePublisher({ web: { uri: "https://www.consumerfinance.gov/ask-cfpb/x", title: "x" } })).toBe("consumerfinance.gov");
  });
  it("no grounding means the built-in CFPB panel carries the content", () => expect(gate(answer, undefined, TODAY).status).toBe("no-grounding"));
});

describe("wording, privacy marking, network scan", () => {
  it("refuses legal conclusions in model text", () => {
    for (const t of ["You don't owe this debt.", "This notice is invalid.", "The debt is time-barred.", "I recommend paying now.", "The letter appears non-compliant."]) expect(refusedWording(t), t).not.toBeNull();
    for (const t of ["You can ask the collector for verification in writing.", "The CFPB has sample letters you can use."]) expect(refusedWording(t), t).toBeNull();
  });
  it("marks identity on the letter, and the scan catches each value if it leaks", () => {
    const lines = L(["Harbor Point Recovery LLC   To: Jordan A. Sample", "P.O. Box 4410   417 Linden Avenue, Apt 3B", "Tempe, AZ 85280   Dayton, OH 45402", "(800) 555-0100   Reference: 984-505", "Total amount of the debt now: $2,540.00"]);
    const marked = markPrivate(lines).map((m) => m.value);
    expect(marked).toContain("984-505");
    expect(marked).toContain("$2,540.00");
    expect(scanRequest(`${BODY} ref 984-505`, { savedDetails: marked, letterLines: [] }).length).toBeGreaterThan(0);
    expect(scanRequest(`${BODY} Jordan`, { savedDetails: marked, letterLines: [] }).length).toBeGreaterThan(0);
  });
  it("the real cloud prompt passes the scan, and canaries in altered formats are caught", () => {
    const secrets = { savedDetails: ["Jordan A. Sample", "417 Linden Avenue, Apt 3B", "4417 2290 1182", "j.sample@example.org", "555-201-7788"], letterLines: ["Call or write to us by December 22, 2026, to dispute all or part of the debt."] };
    expect(scanRequest(BODY, secrets)).toEqual([]);
    for (const leak of ["jordan  a.  SAMPLE", "417 linden ave", "account 2290", "call 555-201-7788", "write to j.sample@example.org", "you owe $2,284.56", "Call or write to us by December 22, 2026, to dispute all or part of the debt.", "ref 58434512"])
      expect(scanRequest(BODY + " " + leak, secrets).length, leak).toBeGreaterThan(0);
  });
  it("no false block on any of the 60 extended letters", () => {
    const bad: string[] = [];
    for (const l of buildLetters(TODAY)) {
      const lines = L(l.rows.flatMap((r) => [r.left, r.right, r.para, r.heading].filter(Boolean) as string[]));
      const marked = markPrivate(lines).map((m) => m.value);
      const r = scanRequest(BODY, { savedDetails: marked, letterLines: lines.map((x) => x.text) });
      if (r.length) bad.push(`${l.id}: ${r.join(" ")}`);
    }
    expect(bad).toEqual([]);
  });
});

describe("misc", () => {
  it("calendar reminder carries no identity", () => {
    const ics = reminderIcs("2026-12-22", new Date("2026-11-29T01:00:00Z"));
    expect(ics).toContain("DTSTART;VALUE=DATE:20261215");
    expect(ics).not.toMatch(/\$|@[a-z]/i);
  });
  it("finds US dates and rejects impossible ones", () => {
    expect(findDates("by December 22, 2026 or 02/30/2026").map((d) => d.iso)).toEqual(["2026-12-22"]);
  });
  it("the extended set has the asked shape", () => {
    const ls = buildLetters(TODAY);
    expect(ls.filter((l) => l.kind === "validation").length).toBe(30);
    expect(ls.filter((l) => l.kind === "court").length).toBe(15);
    expect(ls.filter((l) => l.kind === "confusing").length).toBe(15);
  });
});

describe("sample dates follow the device date", () => {
  it("shifts every date in its own format and fixes the weekday", async () => {
    const { shiftText, sampleOffset } = await import("../src/lib/shiftDates");
    expect(sampleOffset("2026-12-11")).toBe(12);
    expect(shiftText("Last day to dispute in writing: Friday, December 18, 2026.", 12)).toBe("Last day to dispute in writing: Wednesday, December 30, 2026.");
    expect(shiftText("Call or write to us by 12/28/2026 to dispute", 12)).toBe("Call or write to us by 01/09/2027 to dispute");
    expect(shiftText("As of June 1, 2026, you owed $1,190.00.", 0)).toBe("As of June 1, 2026, you owed $1,190.00.");
  });
});

describe("never-say list from the concept note", () => {
  it("refuses judging words seen in a live grounded answer (29 Nov)", () => {
    for (const t of ["Because the notice missed key itemization details, ask for more.", "Missing Itemization: the notice lacks required baseline details", "ask for a compliant accounting", "the letter failed to include the itemization date"]) expect(refusedWording(t), t).not.toBeNull();
    for (const t of ["You can ask the collector for an itemization in writing.", "The itemization date was not found in the reviewed text."]) expect(refusedWording(t), t).toBeNull();
  });
});

describe("checkFacts: a 'not found' claim must survive plain code", () => {
  it("never lets a not-found claim stand when the letter shows the item", async () => {
    const { checkFacts } = await import("../src/lib/checkFacts");
    const { REAL_CFPB_NOTICE } = await import("../src/samples/realNotice");
    const rev = { noticeType: "VALIDATION_NOTICE", debtCategory: "CREDIT_CARD", deadline: { state: "needs_review", reason: "x" }, problems: [],
      facts: [{ item: "COLLECTOR_NAME", state: "NOT_FOUND", line: null }, { item: "CREDITOR_NAME", state: "NOT_FOUND", line: null }, { item: "ITEMIZATION", state: "NOT_FOUND", line: null }] } as never;
    const out = checkFacts(rev, REAL_CFPB_NOTICE);
    // Since 29 Nov a line that plainly carries the item makes it found on that line (the itemization is on line 14 of the real notice).
    expect(out.facts.map((f) => f.state)).toEqual(["FOUND", "FOUND", "FOUND"]);
    expect(out.facts[2].line).toBe(14);
    const plain = checkFacts({ ...(rev as object), facts: [{ item: "ITEMIZATION", state: "NOT_FOUND", line: null }] } as never, ["You now owe $412.18."]);
    expect(plain.facts[0].state).toBe("NOT_FOUND");
  });
});

describe("checkFacts: plain code marks found items on their line (29 Nov review of sample 1)", () => {
  const base = { noticeType: "VALIDATION_NOTICE", debtCategory: "MEDICAL", deadline: { state: "needs_review", reason: "x" }, problems: [] };
  const all = ["ITEMIZATION", "ITEMIZATION_DATE", "CURRENT_AMOUNT", "DISPUTE_END_DATE", "COLLECTOR_NAME", "CREDITOR_NAME"] as const;
  // Every combination the model could return for the two itemization rows gives the same checklist.
  it("sample 1: both itemization rows are found on line 8, whatever the model said", async () => {
    const { checkFacts } = await import("../src/lib/checkFacts");
    const { buildPacket } = await import("../src/core/record");
    const { SAMPLE_PRINTED_DATE } = await import("../src/core/samples");
    const answers = [
      { state: "NOT_FOUND", line: null }, { state: "UNRESOLVED", line: null }, { state: "FOUND", line: 3 }, { state: "FOUND", line: 8 }, { state: "NEEDS_REVIEW", line: 9 },
    ];
    for (const a of answers) {
      const rev = { ...base, facts: all.map((item) => (item.startsWith("ITEMIZATION") ? { item, ...a } : { item, state: "UNRESOLVED", line: null })) } as never;
      const out = checkFacts(rev, SAMPLE_PRINTED_DATE);
      const it8 = out.facts.filter((f) => f.item.startsWith("ITEMIZATION"));
      expect(it8, JSON.stringify(a)).toEqual([{ item: "ITEMIZATION", state: "FOUND", line: 8 }, { item: "ITEMIZATION_DATE", state: "FOUND", line: 8 }]);
      expect(buildPacket(out, "DO_NOT_RECOGNISE").items_not_found).not.toContain("ITEMIZATION");
      expect(buildPacket(out, "DO_NOT_RECOGNISE").items_not_found).not.toContain("ITEMIZATION_DATE");
    }
    // The whole checklist is the same whatever the model returns, once the deadline card is confirmed on line 9.
    const { reviewRecord } = await import("../src/core/record");
    const seen = new Set<string>();
    for (const a of answers) {
      const raw = { notice_type: "VALIDATION_NOTICE", debt_category: "MEDICAL", dispute_end: { kind: "PRINTED_DATE", line: 9, date_text: "December 2, 2026" }, checklist: all.map((item) => ({ item, ...a, state: a.state === "NEEDS_REVIEW" ? "FOUND" : a.state })) };
      const out = checkFacts(reviewRecord(raw, SAMPLE_PRINTED_DATE, { y: 2026, m: 11, d: 29 }), SAMPLE_PRINTED_DATE);
      seen.add(JSON.stringify(out.facts));
    }
    expect([...seen]).toHaveLength(1);
    expect(JSON.parse([...seen][0])).toEqual([
      { item: "ITEMIZATION", state: "FOUND", line: 8 }, { item: "ITEMIZATION_DATE", state: "FOUND", line: 8 }, { item: "CURRENT_AMOUNT", state: "FOUND", line: 8 },
      { item: "DISPUTE_END_DATE", state: "FOUND", line: 9 }, { item: "COLLECTOR_NAME", state: "FOUND", line: 7 }, { item: "CREDITOR_NAME", state: "FOUND", line: 7 },
    ]);
  });
  it("sample 2: the RE: line names the creditor", async () => {
    const { checkFacts } = await import("../src/lib/checkFacts");
    const { SAMPLE_PROSE_ONLY } = await import("../src/core/samples");
    const rev = { ...base, facts: [{ item: "CREDITOR_NAME", state: "NOT_FOUND", line: null }] } as never;
    expect(checkFacts(rev, SAMPLE_PROSE_ONLY).facts[0]).toEqual({ item: "CREDITOR_NAME", state: "FOUND", line: 4 });
  });
  it("does not invent: an account-number RE: line, a bare 'as of' line and a plain balance are not promoted", async () => {
    const { codeLine } = await import("../src/lib/checkFacts");
    expect(codeLine("CREDITOR_NAME", ["Re: 8841-2207-4471"])).toBeNull();
    expect(codeLine("CREDITOR_NAME", ["Re: account 8841-2207-4471"])).toBeNull();
    expect(codeLine("ITEMIZATION_DATE", ["As of today, please call us."])).toBeNull();
    expect(codeLine("ITEMIZATION", ["You now owe $412.18."])).toBeNull();
    expect(codeLine("CREDITOR_NAME", ["Re: account with Northfield Auto Finance"])).toBe(1);
  });
});
