import { describe, it, expect } from "vitest";
import { validatePacket, serializePacket, USER_GOALS, type Packet } from "../src/core/packet";
import { guardOutbound, scanForIdentity } from "../src/core/guard";
import { parsePrintedDate, daysBetween, assessDeadline } from "../src/core/dates";
import { reviewRecord, buildPacket } from "../src/core/record";
import { courtSignals } from "../src/core/court";
import { rulesOnlyDeadline } from "../src/core/rulesBaseline";
import { assembleLetter, EMPLOYER_LINE } from "../src/core/template";
import { cloudPrompt, onDevicePrompt, chipPrompt, optionsPrompt, QUESTION_CHIPS } from "../src/core/prompts";
import { SAMPLE_PRINTED_DATE, SAMPLE_PROSE_ONLY, SAMPLE_COURT } from "../src/core/samples";

const good: Packet = { notice_type: "VALIDATION_NOTICE", window_open: true, days_remaining: 23, items_not_found: ["ITEMIZATION"], debt_category: "MEDICAL", user_goal: "DO_NOT_RECOGNISE" };
const today = { y: 2026, m: 11, d: 9 };

describe("packet", () => {
  it("accepts a valid packet", () => expect(validatePacket(good).ok).toBe(true));
  it("rejects an extra field", () => expect(validatePacket({ ...good, collector: "Northgate" }).ok).toBe(false));
  it("rejects free text in an enum field", () => expect(validatePacket({ ...good, notice_type: "Maria Delgado" }).ok).toBe(false));
  it("rejects out of range days", () => { expect(validatePacket({ ...good, days_remaining: 61 }).ok).toBe(false); expect(validatePacket({ ...good, days_remaining: 2.5 }).ok).toBe(false); });
  it("rejects a non-code inside the list", () => expect(validatePacket({ ...good, items_not_found: ["8841-2207-4471"] }).ok).toBe(false));
  it("rejects a missing field and non-objects", () => { const { user_goal, ...rest } = good; expect(validatePacket(rest).ok).toBe(false); expect(validatePacket("x").ok).toBe(false); expect(validatePacket(null).ok).toBe(false); });
  it("serialises in a fixed order", () => expect(serializePacket(good)).toBe('{"notice_type":"VALIDATION_NOTICE","window_open":true,"days_remaining":23,"items_not_found":["ITEMIZATION"],"debt_category":"MEDICAL","user_goal":"DO_NOT_RECOGNISE"}'));
});

describe("guard", () => {
  const id = { name: "Maria Delgado", address: "1427 Pinecrest Ave", account: "8841-2207-4471", email: "maria@example.com" };
  it("passes a clean packet", () => expect(guardOutbound(good, id).ok).toBe(true));
  it("blocks an invalid packet", () => expect(guardOutbound({ ...good, note: "hi" }, id).ok).toBe(false));
  it("finds identity in altered formats", () => {
    expect(scanForIdentity("acct 8841 2207 4471", id).length).toBeGreaterThan(0);
    expect(scanForIdentity("MARIA  DELGADO", id).length).toBeGreaterThan(0);
    expect(scanForIdentity("delgado", id).length).toBeGreaterThan(0);
    expect(scanForIdentity("write to maria@example.com", id).length).toBeGreaterThan(0);
    expect(scanForIdentity("owes $1,284.60", {}).length).toBeGreaterThan(0);
  });
  it("the full cloud prompt for every sample packet carries no identity", () => {
    const body = (guardOutbound(good, id) as { ok: true; body: string }).body;
    expect(scanForIdentity(cloudPrompt(body), id)).toEqual([]);
  });
});

describe("dates", () => {
  it("parses printed formats", () => {
    expect(parsePrintedDate("December 2, 2026")).toEqual({ y: 2026, m: 12, d: 2 });
    expect(parsePrintedDate("Dec. 2nd, 2026")).toEqual({ y: 2026, m: 12, d: 2 });
    expect(parsePrintedDate("12/02/2026")).toEqual({ y: 2026, m: 12, d: 2 });
    expect(parsePrintedDate("2 December 2026")).toEqual({ y: 2026, m: 12, d: 2 });
  });
  it("refuses impossible or absent dates", () => { expect(parsePrintedDate("February 30, 2026")).toBeNull(); expect(parsePrintedDate("within thirty days")).toBeNull(); });
  it("counts days", () => expect(daysBetween(today, { y: 2026, m: 12, d: 2 })).toBe(23));
  it("confirms a plausible deadline and flags others", () => {
    expect(assessDeadline("December 2, 2026", today)).toMatchObject({ state: "confirmed", daysRemaining: 23, windowOpen: true });
    expect(assessDeadline("October 1, 2026", today)).toMatchObject({ state: "confirmed", windowOpen: false, daysRemaining: 0 });
    expect(assessDeadline("December 2, 2027", today).state).toBe("needs_review");
    expect(assessDeadline(null, today).state).toBe("needs_review");
  });
});

describe("record review", () => {
  const rec = { notice_type: "VALIDATION_NOTICE", debt_category: "MEDICAL", dispute_end: { kind: "PRINTED_DATE", line: 9, date_text: "December 2, 2026" },
    checklist: [{ item: "ITEMIZATION_DATE", state: "FOUND", line: 8 }, { item: "ITEMIZATION", state: "NOT_FOUND", line: null }, { item: "MADE_UP", state: "FOUND", line: 1 }] };
  it("accepts a record whose date is on its line", () => {
    const r = reviewRecord(rec, SAMPLE_PRINTED_DATE, today);
    expect(r.deadline).toMatchObject({ state: "confirmed", daysRemaining: 23, line: 9 });
    expect(r.facts.find((f) => f.item === "ITEMIZATION")!.state).toBe("NOT_FOUND");
    expect(r.facts.some((f) => (f.item as string) === "MADE_UP")).toBe(false);
  });
  it("refuses a date that is not on the line", () => expect(reviewRecord({ ...rec, dispute_end: { kind: "PRINTED_DATE", line: 3, date_text: "December 2, 2026" } }, SAMPLE_PRINTED_DATE, today).deadline.state).toBe("needs_review"));
  it("refuses a line that does not exist", () => expect(reviewRecord({ ...rec, dispute_end: { kind: "PRINTED_DATE", line: 99, date_text: "December 2, 2026" } }, SAMPLE_PRINTED_DATE, today).deadline.state).toBe("needs_review"));
  it("treats a rule-only letter as needs review", () => expect(reviewRecord({ ...rec, dispute_end: { kind: "RULE_ONLY", line: 7 } }, SAMPLE_PROSE_ONLY, today).deadline.state).toBe("needs_review"));
  it("survives garbage from the model", () => expect(reviewRecord("not json", SAMPLE_PRINTED_DATE, today).deadline.state).toBe("needs_review"));
  it("builds a packet that passes the guard", () => {
    const p = buildPacket(reviewRecord(rec, SAMPLE_PRINTED_DATE, today), "DO_NOT_RECOGNISE");
    expect(guardOutbound(p, { name: "Maria Delgado", account: "8841-2207-4471" }).ok).toBe(true);
    expect(p).toMatchObject({ window_open: true, days_remaining: 23, items_not_found: ["ITEMIZATION"] });
  });
});

describe("court stop", () => {
  it("stops on a summons", () => expect(courtSignals(SAMPLE_COURT).stop).toBe(true));
  it("does not stop on ordinary collection letters", () => { expect(courtSignals(SAMPLE_PRINTED_DATE).stop).toBe(false); expect(courtSignals(SAMPLE_PROSE_ONLY).stop).toBe(false); });
});

describe("rules-only baseline", () => {
  it("finds a printed date", () => expect(rulesOnlyDeadline(SAMPLE_PRINTED_DATE)).toMatchObject({ found: true, line: 9 }));
  it("finds nothing when the deadline is prose", () => expect(rulesOnlyDeadline(SAMPLE_PROSE_ONLY).found).toBe(false));
});

describe("template and prompts", () => {
  const details = { yourName: "A", yourAddress: "B", collectorName: "C", collectorAddress: "D", accountReference: "E", today: "9 November 2026", letterDate: "F", debtDescription: "G", contactAt: "H", employerLine: "" }; // two fields added 29 Nov with the CFPB templates
  it("refuses to assemble without a reviewed template", () => expect(() => assembleLetter("STOP_CONTACT", details, { DO_NOT_RECOGNISE: null, NEED_MORE_INFORMATION: null, STOP_CONTACT: null, HOW_TO_CONTACT_ME: null })).toThrow());
  it("every goal ends in a printable CFPB letter (29 Nov)", () => {
    for (const g of USER_GOALS) {
      const out = assembleLetter(g, details);
      expect(out.text).toContain("Sincerely,\nA"); expect(out.source).toContain("files.consumerfinance.gov");
    }
    const contact = assembleLetter("HOW_TO_CONTACT_ME", details).text;
    expect(contact).toContain("You can only contact me at:\n\nH\n\nThank you"); expect(contact).not.toMatch(/\n{3,}/);
    expect(assembleLetter("HOW_TO_CONTACT_ME", { ...details, employerLine: EMPLOYER_LINE }).text).toContain("H\n\nMy employer prohibits me from receiving communications like this at work.\n\nThank you");
  });
  it("fills every placeholder and names its source", () => {
    const t = { DO_NOT_RECOGNISE: { goal: "DO_NOT_RECOGNISE" as const, sourceTitle: "T", sourceUrl: "https://www.consumerfinance.gov/", reviewedOn: "29 November 2026", body: "{{today}} {{yourName}} {{yourAddress}} {{collectorName}} {{collectorAddress}} {{accountReference}}" }, NEED_MORE_INFORMATION: null, STOP_CONTACT: null, HOW_TO_CONTACT_ME: null };
    const out = assembleLetter("DO_NOT_RECOGNISE", details, t);
    expect(out.text).toBe("9 November 2026 A B C D E"); expect(out.source).toContain("consumerfinance.gov");
  });
  it("numbers the lines in the on-device prompt", () => expect(onDevicePrompt(["a", "b"])).toContain("1: a\n2: b"));
  it("every packet-only prompt is free of identity", () => {
    const id = { name: "Maria Delgado", account: "8841-2207-4471" };
    const body = (guardOutbound(good, id) as { ok: true; body: string }).body;
    for (const c of QUESTION_CHIPS) expect(scanForIdentity(chipPrompt(body, c), id)).toEqual([]);
    expect(scanForIdentity(optionsPrompt(body), id)).toEqual([]);
  });
});
