// The Compare panel's scoring and the rules-only numbers on the ten samples.
import { expect, it } from "vitest";
import { SAMPLES } from "../src/core/samples";
import { reviewRecord } from "../src/core/record";
import { courtSignals } from "../src/core/court";
import { score } from "../src/Compare";
import { readWithRules } from "../src/ai/read";

const today = { y: 2026, m: 11, d: 29 };

it("ten sample letters: four printed dates, four rule-only, one court summons, one settlement offer", () => {
  expect(SAMPLES.length).toBe(10);
  expect(SAMPLES.filter((s) => s.expected.kind === "PRINTED_DATE").length).toBe(4);
  expect(SAMPLES.filter((s) => s.expected.kind === "RULE_ONLY").length).toBe(4);
});

it("rules-only reader on the samples: measured counts", () => {
  const out = SAMPLES.map((s) => {
    const stopped = courtSignals(s.lines).stop;
    const raw = stopped ? null : readWithRules(s.lines).raw;
    return score(s.expected, raw ? reviewRecord(raw, s.lines, today) : null, stopped, raw);
  });
  expect(out.filter((o) => o === "right").length).toBe(3);
  expect(out.filter((o) => o === "wrong").length).toBe(1); // the settlement offer's payment date (before checkDisputeLine)
  expect(out.filter((o) => o === "stopped").length).toBe(1);
});

it("a correct on-device record scores right; a rule-only record scores as a rule found", () => {
  const s = SAMPLES.find((x) => x.id === "deadline-label")!;
  const raw = { notice_type: "VALIDATION_NOTICE", debt_category: "CREDIT_CARD", dispute_end: { kind: "PRINTED_DATE", line: 9, date_text: "December 18, 2026" }, checklist: [] };
  expect(score(s.expected, reviewRecord(raw, s.lines, today), false, raw)).toBe("right");
  const p = SAMPLES.find((x) => x.id === "prose-medical")!;
  const raw2 = { notice_type: "VALIDATION_NOTICE", debt_category: "MEDICAL", dispute_end: { kind: "RULE_ONLY", line: 8 }, checklist: [] };
  expect(score(p.expected, reviewRecord(raw2, p.lines, today), false, raw2)).toBe("rule-found");
});

it("the dispute-line check turns a confirmed payment date into Needs review, for both readers", async () => {
  const { checkDisputeLine } = await import("../src/lib/disputeLine");
  const s = SAMPLES.find((x) => x.id === "settlement")!;
  const raw = readWithRules(s.lines).raw;
  expect(score(s.expected, reviewRecord(raw, s.lines, today), false, raw)).toBe("wrong");
  expect(score(s.expected, checkDisputeLine(reviewRecord(raw, s.lines, today), s.lines), false, raw)).toBe("review");
  for (const p of SAMPLES.filter((x) => x.expected.kind === "PRINTED_DATE")) {
    const ok = { notice_type: "VALIDATION_NOTICE", debt_category: "OTHER", dispute_end: { kind: "PRINTED_DATE", line: p.lines.findIndex((l) => l.includes((p.expected as { date_text: string }).date_text.split(" ")[0])) + 1, date_text: (p.expected as { date_text: string }).date_text }, checklist: [] };
    expect(checkDisputeLine(reviewRecord(ok, p.lines, today), p.lines).deadline.state, p.id).toBe("confirmed");
  }
});

it("normaliseRecord moves a quoted date to the adjacent line it is on, and turns 'within thirty days' into a rule", async () => {
  const { normaliseRecord } = await import("../src/lib/normalise");
  const s = SAMPLES.find((x) => x.id === "form-style")!;
  const off = { notice_type: "VALIDATION_NOTICE", debt_category: "UTILITY", dispute_end: { kind: "PRINTED_DATE", line: 9, date_text: "12/28/2026" }, checklist: [] };
  expect(reviewRecord(off, s.lines, today).deadline.state).toBe("needs_review");
  expect(reviewRecord(normaliseRecord(off, s.lines), s.lines, today).deadline.state).toBe("confirmed");
  const p = SAMPLES.find((x) => x.id === "prose-short")!;
  const rule = { notice_type: "VALIDATION_NOTICE", debt_category: "TELECOM", dispute_end: { kind: "PRINTED_DATE", line: 6, date_text: "within 30 days" }, checklist: [] };
  expect((normaliseRecord(rule, p.lines) as { dispute_end: { kind: string } }).dispute_end.kind).toBe("RULE_ONLY");
  const far = { ...off, dispute_end: { kind: "PRINTED_DATE", line: 3, date_text: "12/28/2026" } };
  expect(reviewRecord(normaliseRecord(far, s.lines), s.lines, today).deadline.state).toBe("needs_review");
});
