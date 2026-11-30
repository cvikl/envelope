// One more plain-code check after reviewRecord, applied the same way to Gemini Nano and to the
// rules-only reader: a dispute end date is confirmed only when the sentence that carries the date
// talks about disputing and not about paying, or when the line just before it talks about
// disputing and the date's own sentence is not about paying. A date to pay or to accept an offer
// becomes "Needs review".
// Added 29 Nov 2026 after both readers confirmed a settlement offer's payment date.
// 30 Nov 2026: checked per sentence, not per line. "To settle this account pay $350.00 by
// December 15, 2026. This offer does not affect your right to dispute." on one line had passed,
// because the word "dispute" sat in the next sentence.

import type { Reviewed } from "../core/record";
import { DISPUTE, PAYMENT, sentences } from "../core/sentences";
import { parsePrintedDate } from "../core/dates";

export function checkDisputeLine(rev: Reviewed, lines: string[]): Reviewed {
  const d = rev.deadline;
  if (d.state !== "confirmed" || !d.line) return rev;
  const here = lines[d.line - 1] ?? "";
  const before = lines[d.line - 2] ?? "";
  // The sentence whose printed date is the confirmed date; the whole line if none matches.
  const same = (t: string) => { const p = parsePrintedDate(t); return !!p && p.y === d.date.y && p.m === d.date.m && p.d === d.date.d; };
  const s = sentences(here).find(same) ?? here;
  if (!PAYMENT.test(s) && (DISPUTE.test(s) || DISPUTE.test(before))) return rev;
  return { ...rev, deadline: { state: "needs_review", reason: "The date is not in a sentence about disputing the debt. It may be a date to pay or to accept an offer.", line: d.line } };
}
