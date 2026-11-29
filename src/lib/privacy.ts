// "Mark what stays private": plain code marks names, addresses, account and reference numbers,
// amounts and dates on the letter, so the user can see what stays, and so the guard can scan
// every request for them. The boundary does not depend on this step (the packet has no text
// field); it is defence in depth and the list on the "What leaves this device" screen.

import { findDates } from "./findDates";
import type { Line } from "./lines";

export interface Marked {
  kind: "name or address" | "account or reference number" | "amount" | "date" | "phone" | "web or e-mail";
  value: string;
  line: number;
}

export function markPrivate(lines: Line[]): Marked[] {
  const out: Marked[] = [];
  const add = (kind: Marked["kind"], value: string, line: number) => {
    const v = value.trim();
    if (v.length >= 3 && !out.some((o) => o.value === v)) out.push({ kind, value: v, line });
  };
  lines.forEach((l, i) => {
    const t = l.text;
    for (const m of t.matchAll(/\$\s?[\d,]+(?:\.\d{2})?/g)) add("amount", m[0], l.n);
    for (const d of findDates(t)) add("date", d.text, l.n);
    for (const m of t.matchAll(/\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/g)) add("phone", m[0], l.n);
    for (const m of t.matchAll(/[\w.+-]+@[\w-]+\.[\w.]+|www\.[\w.-]+\.[a-z]{2,}[\w/.-]*/gi)) add("web or e-mail", m[0], l.n);
    for (const m of t.matchAll(/(?:\b(?:reference|ref\.?|account(?:\s+(?:no\.?|number|ending))?|acct\.?|number|no\.)|#)\s*:?\s*([A-Z0-9-]*\d[A-Z0-9-]*)/gi)) add("account or reference number", m[1], l.n);
    for (const m of t.matchAll(/\b(?:x{2,}|\*{2,})[-\s]?\d{3,}\b|\b\d{3,}(?:-\d{2,})+\b/gi)) add("account or reference number", m[0], l.n);
    // The addressee block: "To: Name", the next lines with a street or a ZIP.
    const to = t.match(/\bTo:\s*(.+?)(?:\s{2,}|$)/);
    if (to) add("name or address", to[1].split(/\s+(?=Reference|Ref)/i)[0], l.n);
    if (/\b\d{1,6}\s+[A-Z][a-z]+.*\b(street|st|avenue|ave|road|rd|lane|ln|drive|dr|court|ct|blvd|way|pkwy|place|pl)\b/i.test(t)) add("name or address", t, l.n);
    if (/\b[A-Z][a-z]+,\s*[A-Z]{2}\s+\d{5}(-\d{4})?\b/.test(t)) add("name or address", t.match(/\b[A-Z][a-z]+,\s*[A-Z]{2}\s+\d{5}(-\d{4})?\b/)![0], l.n);
    if (i < 12 && /\b(P\.?O\.? Box|Apt|Apartment|Suite)\b/i.test(t)) add("name or address", t, l.n);
    // A person's name on its own line in the header, or after "Dear".
    const person = t.match(/^(?:Dear\s+)?([A-Z][a-z]+(?:\s+[A-Z]\.)?(?:\s+[A-Z][a-z'-]+){1,2}),?$/);
    if (i < 8 && person && !/^(Dear|Re|To)$/.test(person[1])) add("name or address", person[1], l.n);
    // The collector's or creditor's name as the letterhead (first line, capitals).
    if (i === 0 && /^[A-Z0-9 .,&'-]{6,}$/.test(t) && /[A-Z]{3,}/.test(t)) add("name or address", t, l.n);
  });
  return out;
}
