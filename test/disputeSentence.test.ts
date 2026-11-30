import { test, expect } from "vitest";
import { readWithRules } from "../src/ai/read";
import { reviewRecord } from "../src/core/record";
import { normaliseRecord } from "../src/lib/normalise";
import { checkDisputeLine } from "../src/lib/disputeLine";
const today = { y: 2026, m: 11, d: 30 };
const run = (paste: string, raw?: unknown) => { const texts = paste.split("\n"); const r = raw ?? readWithRules(texts).raw; return checkDisputeLine(reviewRecord(normaliseRecord(r, texts), texts, today), texts).deadline; };
const A = `SUMMIT RECEIVABLES INC\n100 State Street, Albany, NY 12207\nRef SR-7781-22\nTo settle this account pay $350.00 by December 15, 2026. This offer does\nnot affect your right to dispute.\nYou may dispute this debt in writing by 12/20/2026.`;
const B = `SUMMIT RECEIVABLES INC\n100 State Street, Albany, NY 12207\nRef SR-7781-22\nTo settle this account pay $350.00 by December 15, 2026. This offer does not affect your right to dispute.\nYou may dispute this debt in writing by 12/20/2026.`;
const C = `SUMMIT RECEIVABLES INC\nTo settle this account pay $350.00 by December 15, 2026. This offer does not affect your right to dispute. You may dispute this debt in writing by 12/20/2026.`;
for (const [name, p] of [["A",A],["B",B],["C",C]] as const) test(name, () => {
  const rules = run(p);
  expect(rules.state === "confirmed" ? (rules as any).date.d : "nr").not.toBe(15); // Dec 20 or Needs review, never Dec 15 (Bernard, 30 Nov)
  const line = p.split("\n").findIndex(l=>l.includes("December 15"))+1;
  const nano = run(p, { notice_type: "SETTLEMENT_OFFER", debt_category: "UNKNOWN", dispute_end: { kind: "PRINTED_DATE", line, date_text: "December 15, 2026" }, checklist: [] });
  expect(nano.state).toBe("needs_review");
});

import { rulesNoticeType, rulesDebtCategory } from "../src/ai/read";
import { SAMPLES } from "../src/core/samples";
test("rules reader names the example letter: a medical validation notice (Bernard, 30 Nov)", () => {
  const s = SAMPLES.find((x) => x.id === "printed-date")!;
  expect(rulesNoticeType(s.lines)).toBe("VALIDATION_NOTICE");
  expect(rulesDebtCategory(s.lines)).toBe("MEDICAL");
});
