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

export function checkFacts(rev: Reviewed, lines: string[]): Reviewed {
  const problems = [...rev.problems];
  const facts = rev.facts.map((f): ReviewedFact => {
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
