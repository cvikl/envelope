// The rules-only reader: regular expressions and date patterns over the same numbered lines.
// It exists for two reasons: as the baseline Gemini Nano must beat, and as the honest reader
// when the on-device model is unavailable (labelled as such on screen).

import { findDates } from "./dates";
import type { Extraction } from "./extraction";
import type { Line } from "./lines";
import type { ChecklistItem, DebtCategory, NoticeType, ObservedState } from "./schema";

const first = (lines: Line[], re: RegExp) => lines.find((l) => re.test(l.text)) ?? null;

export function rulesRead(lines: Line[]): Extraction {
  const all = lines.map((l) => l.text).join("\n");

  // Deadline: a date on a line that also says dispute + by/before.
  let deadline: Extraction["deadline"] = { kind: "NONE", line: null, date_as_printed: null };
  for (const l of lines) {
    if (/disput/i.test(l.text) && /\b(by|before|no later than|until)\b/i.test(l.text)) {
      const ds = findDates(l.text);
      if (ds.length) {
        deadline = { kind: "PRINTED_DATE", line: l.n, date_as_printed: ds[0].text };
        break;
      }
    }
  }
  if (deadline.kind === "NONE") {
    const rule = first(lines, /\b(within|in)\s+(thirty|30)\s*(\(30\)\s*)?days\b/i);
    if (rule) deadline = { kind: "RULE_ONLY", line: rule.n, date_as_printed: null };
  }

  let letter_type: NoticeType = "OTHER_COLLECTION_LETTER";
  if (/is a debt collector|validation|dispute all or part|how can you dispute/i.test(all)) letter_type = "VALIDATION_NOTICE";
  else if (/settle|settlement|discount|resolve (this|your) account for/i.test(all)) letter_type = "SETTLEMENT_OFFER";
  else if (/judgment|lawsuit was filed|previously sued/i.test(all)) letter_type = "MENTIONS_EARLIER_LITIGATION";
  else if (/payment (is )?due|past due|please (remit|pay)/i.test(all)) letter_type = "PAYMENT_REMINDER";

  let debt_category: DebtCategory = "UNRESOLVED";
  const cats: [DebtCategory, RegExp][] = [
    ["MEDICAL", /hospital|medical|clinic|health|physician|ambulance|radiology|dental/i],
    ["CREDIT_CARD", /credit card|card account|visa|mastercard/i],
    ["AUTO_LOAN", /auto|vehicle|car loan/i],
    ["STUDENT_LOAN", /student loan|tuition/i],
    ["UTILITY", /electric|water|gas company|utility|energy/i],
    ["TELECOM", /wireless|mobile|cable|internet|telecom/i],
    ["RENT", /apartment|lease|rent|property management/i],
    ["PERSONAL_LOAN", /personal loan|installment loan/i],
  ];
  for (const [c, re] of cats) if (re.test(all)) { debt_category = c; break; }

  const item = (it: ChecklistItem, re: RegExp): { item: ChecklistItem; state: ObservedState; line: number | null } => {
    const l = first(lines, re);
    return l ? { item: it, state: "FOUND", line: l.n } : { item: it, state: "NOT_FOUND_IN_REVIEWED_TEXT", line: null };
  };
  const checklist = {
    items: [
      item("COLLECTOR_NAME", /is a debt collector/i),
      item("CREDITOR_NAME", /(debt (that )?you owe to|original creditor|owed to)\s+\S/i),
      item("ITEMIZATION_DATE", /\bas of\b.*\d{4}/i),
      item("AMOUNT_ON_ITEMIZATION_DATE", /\bas of\b.*(owed|balance).*\$/i),
      item("INTEREST_SINCE_ITEMIZATION", /interest.*\$|\$.*interest/i),
      item("FEES_SINCE_ITEMIZATION", /\bfees?\b.*\$|\$.*\bfees?\b/i),
      item("PAYMENTS_SINCE_ITEMIZATION", /(paid|credited|payments?).*\$/i),
      item("CURRENT_AMOUNT", /(total amount|amount of the debt now|current balance|balance due).*\$/i),
      deadline.kind === "PRINTED_DATE"
        ? { item: "DISPUTE_END_DATE" as const, state: "FOUND" as const, line: deadline.line }
        : { item: "DISPUTE_END_DATE" as const, state: "NOT_FOUND_IN_REVIEWED_TEXT" as const, line: null },
    ],
  };

  const parties = {
    collector_line: first(lines, /is a debt collector/i)?.n ?? null,
    creditor_line: first(lines, /(owe to|original creditor|owed to)/i)?.n ?? null,
    current_amount_line: first(lines, /(total amount|amount of the debt now|current balance|balance due)/i)?.n ?? null,
    reference_line: first(lines, /(reference|account (no|number|#))/i)?.n ?? null,
  };

  return { classify: { letter_type, debt_category, court_signal_lines: [] }, deadline, checklist, parties };
}
