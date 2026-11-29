// Plain-code checks on the checklist the on-device model returns, after reviewRecord. A "found"
// item must sit on a line that carries what the item is (an amount, a date). The dispute end date
// on the checklist can never say more than the deadline card: if plain code did not confirm the
// date, the item is "Needs review" too. The model never decides what is found on its own.

import type { Reviewed, ReviewedFact } from "../core/record";
import { parsePrintedDate } from "../core/dates";
import { findDates } from "./findDates";

const hasAmount = (t: string) => /\$\s?\d/.test(t);
const hasDate = (t: string) => findDates(t).length > 0 || !!parsePrintedDate(t);

const NEEDS: Partial<Record<ReviewedFact["item"], (t: string) => boolean>> = {
  CURRENT_AMOUNT: hasAmount,
  ITEMIZATION: hasAmount,
  ITEMIZATION_DATE: hasDate,
  DISPUTE_END_DATE: hasDate,
};

// "Not found" is a claim too: it goes into the packet as items_not_found. When the letter visibly
// carries the item (a plain-code signal on some line), the claim becomes "Unresolved" instead.
const PRESENT: Partial<Record<ReviewedFact["item"], RegExp>> = {
  COLLECTOR_NAME: /\bis a debt collector\b|\bthis (office|communication) is from a debt collector\b/i,
  CREDITOR_NAME: /\b(owe|owed) to [A-Z][\w&.,' -]{2,}|\bcreditor\b[^.]*:\s*[A-Z]/,
  CURRENT_AMOUNT: /\b(now owe|amount of the debt now|balance (due|owed)|amount due)\b[^$]*\$\s?\d/i,
  ITEMIZATION_DATE: /\bas of [A-Z][a-z]+\.? \d{1,2},? \d{4}/i,
  ITEMIZATION: /\bcharged\b[^.]*\b(interest|fees)\b|\b(interest|fees)\b[^.]*\$\s?\d|\bpaid or (were )?credited\b/i,
};

// "Found" by plain code (29 Nov 2026, after a review of sample 1 gave three different checklists in
// three runs): a line that plainly carries the item makes it FOUND on that line, whatever the model
// said. Applied the same way to both readers; where plain code and the model disagree, plain code wins.
const FOUND_BY_CODE: Partial<Record<ReviewedFact["item"], (t: string) => boolean>> = {
  // "As of June 1, 2026, you owed $1,190.00": the itemization date, with its amount on the line.
  ITEMIZATION_DATE: (t) => /\bas of\b/i.test(t) && hasDate(t) && hasAmount(t),
  // "Between June 1, 2026 and today you were charged $94.60 in interest": the itemization.
  ITEMIZATION: (t) => hasAmount(t) && (/\bbetween\b[^.]*\$\s?\d/i.test(t) || /\byou were charged\b/i.test(t)),
  // "RE: Brightwave Wireless, reference ...": a reference line that names a company.
  CREDITOR_NAME: (t) => /^\s*(RE|Re|re)\s*:\s*(account with\s+)?[A-Z][A-Za-z&'.-]*[A-Za-z]/.test(t) && !/^\s*re\s*:\s*(account|acct|reference|ref)\b[^A-Z]*$/i.test(t),
};

/** The first line (1-based) that plain code reads as carrying the item, or null. */
export function codeLine(item: ReviewedFact["item"], lines: string[]): number | null {
  const test = FOUND_BY_CODE[item];
  const present = PRESENT[item];
  let i = test ? lines.findIndex((l) => test(l)) : -1;
  // The wordings plain code already trusts as "the letter carries it" also give the line.
  if (i < 0 && present) i = lines.findIndex((l) => present.test(l));
  return i < 0 ? null : i + 1;
}

export function checkFacts(rev: Reviewed, lines: string[]): Reviewed {
  const problems = [...rev.problems];
  const facts = rev.facts.map((f): ReviewedFact => {
    // The dispute end date on the checklist follows the deadline card: found where plain code confirmed it.
    if (f.item === "DISPUTE_END_DATE" && rev.deadline.state === "confirmed" && rev.deadline.line) return { item: f.item, state: "FOUND", line: rev.deadline.line };
    const byCode = codeLine(f.item, lines);
    if (byCode) return { item: f.item, state: "FOUND", line: byCode };
    if (f.item === "DISPUTE_END_DATE" && f.state === "FOUND" && rev.deadline.state !== "confirmed") {
      problems.push("the dispute end date was not confirmed by plain code");
      return { ...f, state: "NEEDS_REVIEW" };
    }
    const test = NEEDS[f.item];
    if (f.state === "FOUND" && f.line && test && !test(lines[f.line - 1] ?? "")) {
      problems.push(`${f.item} points at a line without ${test === hasAmount ? "an amount" : "a date"}`);
      return { ...f, state: "NEEDS_REVIEW" };
    }
    const present = PRESENT[f.item];
    if (f.state === "NOT_FOUND" && present && lines.some((l) => present.test(l))) {
      problems.push(`${f.item} was reported as not found, but the letter appears to contain it`);
      return { ...f, state: "UNRESOLVED", line: null };
    }
    return f;
  });
  return { ...rev, facts, problems };
}
