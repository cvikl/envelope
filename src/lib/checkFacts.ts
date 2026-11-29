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
    return f;
  });
  return { ...rev, facts, problems };
}
