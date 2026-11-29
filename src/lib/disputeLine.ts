// One more plain-code check after reviewRecord, applied the same way to Gemini Nano and to the
// rules-only reader: a dispute end date is confirmed only when its line talks about disputing, or
// when the line just before it does and the date's own line is not about paying. A date to pay or
// to accept an offer becomes "Needs review".
// Added 29 Nov 2026 after both readers confirmed a settlement offer's payment date.

import type { Reviewed } from "../core/record";

const DISPUTE = /\bdisput/i;
const PAYMENT = /\b(pay|payment|paid|remit|due|offer|settle|settlement|expires?)\b/i;

export function checkDisputeLine(rev: Reviewed, lines: string[]): Reviewed {
  const d = rev.deadline;
  if (d.state !== "confirmed" || !d.line) return rev;
  const here = lines[d.line - 1] ?? "";
  const before = lines[d.line - 2] ?? "";
  if (DISPUTE.test(here) || (DISPUTE.test(before) && !PAYMENT.test(here))) return rev;
  return { ...rev, deadline: { state: "needs_review", reason: "The date is not on a line about disputing the debt. It may be a date to pay or to accept an offer.", line: d.line } };
}
