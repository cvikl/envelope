// Plain code that tidies the on-device model's record before reviewRecord checks it. It never adds
// a date the letter does not print and never confirms anything itself; reviewRecord and
// checkDisputeLine still decide. Two cases seen in the Compare runs on 29 Nov 2026:
// 1. The model quotes the exact printed date but points at the line next to it. If the quoted
//    text appears on the line just above or below, the reference is moved to that line.
// 2. The model labels a 30-day rule as a printed date ("within thirty days"). If the quoted text
//    is not a date and speaks of days, the record says that only a rule is stated.

import { parsePrintedDate } from "../core/dates";

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

export function normaliseRecord(raw: unknown, lines: string[]): unknown {
  if (!raw || typeof raw !== "object") return raw;
  const r = raw as { dispute_end?: { kind?: string; line?: number; date_text?: string } };
  const de = r.dispute_end;
  if (!de || de.kind !== "PRINTED_DATE" || typeof de.date_text !== "string") return raw;
  const text = de.date_text;
  if (!parsePrintedDate(text)) {
    if (/\bdays?\b/i.test(text)) return { ...r, dispute_end: { kind: "RULE_ONLY", line: de.line } };
    return raw;
  }
  const n = de.line;
  const has = (i: number) => i >= 1 && i <= lines.length && norm(lines[i - 1]).includes(norm(text));
  if (typeof n === "number" && !has(n)) {
    const near = [n - 1, n + 1].filter(has);
    if (near.length === 1) return { ...r, dispute_end: { ...de, line: near[0] } };
  }
  return raw;
}
