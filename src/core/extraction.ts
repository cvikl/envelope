// What the on-device model is asked to return, and the JSON Schemas that constrain it.
// The model READS: it points at line numbers. Plain code then DECIDES (see decide.ts).

import { CHECKLIST_ITEMS, DEBT_CATEGORIES, NOTICE_TYPES, OBSERVED_STATES, type ChecklistItem, type DebtCategory, type NoticeType, type ObservedState } from "./schema";

export const DEADLINE_KINDS = ["PRINTED_DATE", "RULE_ONLY", "NONE"] as const;
export type DeadlineKind = (typeof DEADLINE_KINDS)[number];

/** Call 1: what kind of letter, which debt, any court signals. */
export interface ClassifyOut {
  letter_type: NoticeType;
  debt_category: DebtCategory;
  court_signal_lines: number[];
}

/** Call 2: the dispute deadline. */
export interface DeadlineOut {
  kind: DeadlineKind;
  /** Line that prints the dispute end date, or states the rule. */
  line: number | null;
  /** The date exactly as printed on that line (local only, never sent). */
  date_as_printed: string | null;
}

/** Call 3: checklist items, each pointing at a line. */
export interface ChecklistOut {
  items: { item: ChecklistItem; state: ObservedState; line: number | null }[];
}

/** Call 4: where the collector, the creditor and the current amount are (lines only). */
export interface PartiesOut {
  collector_line: number | null;
  creditor_line: number | null;
  current_amount_line: number | null;
  reference_line: number | null;
}

export interface Extraction {
  classify: ClassifyOut;
  deadline: DeadlineOut;
  checklist: ChecklistOut;
  parties: PartiesOut;
}

const lineRef = { anyOf: [{ type: "integer", minimum: 1, maximum: 400 }, { type: "null" }] };

export const CLASSIFY_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["letter_type", "debt_category", "court_signal_lines"],
  properties: {
    letter_type: { enum: [...NOTICE_TYPES] },
    debt_category: { enum: [...DEBT_CATEGORIES] },
    court_signal_lines: { type: "array", maxItems: 10, items: { type: "integer", minimum: 1, maximum: 400 } },
  },
};

export const DEADLINE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "line", "date_as_printed"],
  properties: {
    kind: { enum: [...DEADLINE_KINDS] },
    line: lineRef,
    date_as_printed: { anyOf: [{ type: "string", maxLength: 40 }, { type: "null" }] },
  },
};

export const CHECKLIST_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      maxItems: CHECKLIST_ITEMS.length,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["item", "state", "line"],
        properties: { item: { enum: [...CHECKLIST_ITEMS] }, state: { enum: [...OBSERVED_STATES] }, line: lineRef },
      },
    },
  },
};

export const PARTIES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["collector_line", "creditor_line", "current_amount_line", "reference_line"],
  properties: { collector_line: lineRef, creditor_line: lineRef, current_amount_line: lineRef, reference_line: lineRef },
};

const BASE = `You read one page of a US debt collection letter. The page is given as numbered lines "Lnn: text".
Answer only with JSON that matches the schema. Point at line numbers that exist. If you are not sure, say UNRESOLVED or null. Never invent a line.`;

export const PROMPTS = {
  classify: `${BASE}
letter_type: VALIDATION_NOTICE if the letter gives validation information and a way to dispute within a period; SETTLEMENT_OFFER if it mainly offers to settle for less; PAYMENT_REMINDER if it mainly asks for payment; MENTIONS_EARLIER_LITIGATION if it refers to a lawsuit or judgment that already happened; OTHER_COLLECTION_LETTER otherwise.
debt_category: the kind of debt (MEDICAL for hospitals, clinics, doctors, ambulance).
court_signal_lines: lines that look like a court document (court caption, case or docket number, plaintiff or defendant, summons, hearing, answer deadline). Empty if none.`,
  deadline: `${BASE}
Find the end of the period in which the reader can dispute the debt.
kind PRINTED_DATE: a line prints a calendar date by which to dispute. Give that line and the date exactly as printed.
kind RULE_ONLY: no date is printed, but a line states a rule such as "within thirty days after receiving this notice". Give that line; date_as_printed null.
kind NONE: neither. line null.
A date for paying, for an offer, or the date of the letter is NOT the dispute end date.`,
  checklist: `${BASE}
For each item, state FOUND with the line where it appears, NOT_FOUND_IN_REVIEWED_TEXT with line null, or UNRESOLVED.
COLLECTOR_NAME: the debt collector's name. CREDITOR_NAME: the creditor the debt is owed to. ITEMIZATION_DATE: the date the itemization starts from ("As of ..."). AMOUNT_ON_ITEMIZATION_DATE: the amount owed on that date. INTEREST_SINCE_ITEMIZATION, FEES_SINCE_ITEMIZATION, PAYMENTS_SINCE_ITEMIZATION: interest, fees, and payments or credits since that date. CURRENT_AMOUNT: the total now. DISPUTE_END_DATE: a printed date by which to dispute.`,
  parties: `${BASE}
Give the line of the debt collector's name, the line of the creditor's name, the line of the current total amount, and the line of the reference or account number. null when absent.`,
};
