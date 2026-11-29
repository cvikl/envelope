// Plain code decides. Every model answer is checked against the visible lines: a reference
// to a line that does not exist, a date that does not parse, or a value that is not on the
// referenced line becomes "Needs review", never a guess.

import { daysBetween, findDates, type FoundDate } from "./dates";
import type { Extraction } from "./extraction";
import type { Line } from "./lines";
import {
  CHECKLIST_ITEMS,
  DAYS_REMAINING_MAX,
  DEBT_CATEGORIES,
  NOTICE_TYPES,
  OBSERVED_STATES,
  type ChecklistItem,
  type DebtCategory,
  type NoticeType,
  type ObservedState,
  type Packet,
  type UserGoal,
} from "./schema";

export type DeadlineStatus = "CONFIRMED" | "RULE_ONLY" | "NONE" | "NEEDS_REVIEW";

export interface DeadlineFinding {
  status: DeadlineStatus;
  iso: string | null;
  printed: string | null;
  line: number | null;
  deviceDate: string;
  daysLeft: number | null;
  /** "past" when the printed date is before today; "implausible" when it is more than 60 days away. */
  flag: "past" | "implausible" | null;
  reason: string;
}

export interface ItemFinding {
  item: ChecklistItem;
  state: ObservedState;
  line: number | null;
  needsReview: boolean;
}

export interface Findings {
  noticeType: NoticeType;
  debtCategory: DebtCategory;
  deadline: DeadlineFinding;
  items: ItemFinding[];
  /** Local-only values read from the referenced lines, for filling the reply on the device. */
  local: { collector: string | null; creditor: string | null; currentAmount: string | null; reference: string | null };
  /** Which reader produced the extraction. */
  reader: "gemini-nano" | "rules";
}

const lineOf = (lines: Line[], n: number | null | undefined) => (n == null ? null : (lines.find((l) => l.n === n) ?? null));
const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const hasMoney = (s: string) => /\$\s?\d/.test(s);

function decideDeadline(ex: Extraction, lines: Line[], today: string): DeadlineFinding {
  const base = { deviceDate: today, iso: null, printed: null, daysLeft: null, flag: null } as const;
  const d = ex.deadline;
  if (d.kind === "NONE") return { ...base, status: "NONE", line: null, reason: "No dispute end date and no dispute rule was found in the reviewed text." };
  const l = lineOf(lines, d.line);
  if (!l) return { ...base, status: "NEEDS_REVIEW", line: null, reason: "The reader pointed at a line that does not exist." };
  if (d.kind === "RULE_ONLY") {
    if (/\b(thirty|30)\b/i.test(l.text) && /\bdays?\b/i.test(l.text)) {
      return { ...base, status: "RULE_ONLY", line: l.n, reason: "The letter states a rule instead of a printed end date." };
    }
    return { ...base, status: "NEEDS_REVIEW", line: l.n, reason: "The referenced line does not state a day-count rule." };
  }
  const dates = findDates(l.text);
  if (!dates.length) return { ...base, status: "NEEDS_REVIEW", line: l.n, reason: "No date on the referenced line could be read." };
  let pick: FoundDate | undefined;
  if (d.date_as_printed) {
    const want = squash(d.date_as_printed);
    pick = dates.find((x) => squash(x.text) === want) ?? dates.find((x) => findDates(d.date_as_printed!).some((y) => y.iso === x.iso));
    if (!pick) return { ...base, status: "NEEDS_REVIEW", line: l.n, reason: "The date the reader gave is not on the referenced line." };
  } else if (dates.length === 1) {
    pick = dates[0];
  } else {
    return { ...base, status: "NEEDS_REVIEW", line: l.n, reason: "The referenced line has more than one date." };
  }
  if (!/disput|contest|object|verif/i.test(l.text) && !/disput/i.test(lineOf(lines, l.n - 1)?.text ?? "")) {
    return { ...base, status: "NEEDS_REVIEW", line: l.n, reason: "The referenced line does not mention disputing." };
  }
  const daysLeft = daysBetween(today, pick.iso);
  const flag = daysLeft < 0 ? "past" : daysLeft > DAYS_REMAINING_MAX ? "implausible" : null;
  return {
    status: flag === "implausible" ? "NEEDS_REVIEW" : "CONFIRMED",
    iso: pick.iso,
    printed: pick.text,
    line: l.n,
    deviceDate: today,
    daysLeft,
    flag,
    reason: flag === "implausible" ? "The printed date is more than 60 days away, which is unusual for a dispute period." : flag === "past" ? "The printed date has passed." : "The date is printed on the referenced line.",
  };
}

function itemCheck(item: ChecklistItem, l: Line, lines: Line[]): boolean {
  const next = lineOf(lines, l.n + 1)?.text ?? "";
  switch (item) {
    case "ITEMIZATION_DATE":
      return findDates(l.text).length > 0;
    case "AMOUNT_ON_ITEMIZATION_DATE":
    case "INTEREST_SINCE_ITEMIZATION":
    case "FEES_SINCE_ITEMIZATION":
    case "PAYMENTS_SINCE_ITEMIZATION":
    case "CURRENT_AMOUNT":
      return hasMoney(l.text) || hasMoney(next);
    case "DISPUTE_END_DATE":
      return findDates(l.text).length > 0;
    default:
      return /[a-z]{3}/i.test(l.text);
  }
}

export function decide(ex: Extraction, lines: Line[], today: string, reader: Findings["reader"]): Findings {
  const noticeType = (NOTICE_TYPES as readonly string[]).includes(ex.classify.letter_type) ? ex.classify.letter_type : "UNRESOLVED";
  const debtCategory = (DEBT_CATEGORIES as readonly string[]).includes(ex.classify.debt_category) ? ex.classify.debt_category : "UNRESOLVED";
  let deadline = decideDeadline(ex, lines, today);
  if (deadline.status === "NONE" && noticeType === "VALIDATION_NOTICE") {
    deadline = { ...deadline, status: "NEEDS_REVIEW", reason: "This looks like a validation notice, which normally states how long you have to dispute, but no end date or rule was found in the reviewed text. Read the letter for it yourself." };
  }
  const byItem = new Map(ex.checklist.items.map((i) => [i.item, i]));
  const items: ItemFinding[] = CHECKLIST_ITEMS.map((item) => {
    const got = byItem.get(item);
    if (item === "DISPUTE_END_DATE") {
      // One source of truth for the date: the deadline decision above.
      if (deadline.status === "CONFIRMED") return { item, state: "FOUND", line: deadline.line, needsReview: false };
      if (deadline.status === "NEEDS_REVIEW") return { item, state: "UNRESOLVED", line: deadline.line, needsReview: true };
      return { item, state: noticeType === "VALIDATION_NOTICE" ? "NOT_FOUND_IN_REVIEWED_TEXT" : "NOT_APPLICABLE", line: null, needsReview: false };
    }
    if (!got || !(OBSERVED_STATES as readonly string[]).includes(got.state)) return { item, state: "UNRESOLVED", line: null, needsReview: true };
    if (got.state === "FOUND") {
      const l = lineOf(lines, got.line);
      if (!l || !itemCheck(item, l, lines)) return { item, state: "UNRESOLVED", line: got.line ?? null, needsReview: true };
      return { item, state: "FOUND", line: l.n, needsReview: false };
    }
    if (got.state === "NOT_FOUND_IN_REVIEWED_TEXT" && noticeType !== "VALIDATION_NOTICE") return { item, state: "NOT_APPLICABLE", line: null, needsReview: false };
    return { item, state: got.state, line: null, needsReview: got.state === "UNRESOLVED" };
  });

  const text = (n: number | null) => lineOf(lines, n)?.text ?? null;
  const money = (n: number | null) => {
    const t = text(n);
    const m = t?.match(/\$\s?[\d,]+(\.\d{2})?/g);
    return m ? m[m.length - 1].replace(/\s/g, "") : null;
  };
  const collectorText = text(ex.parties.collector_line);
  return {
    noticeType,
    debtCategory,
    deadline,
    items,
    local: {
      collector: collectorText ? (collectorText.match(/^(.*?)\s+is a debt collector/i)?.[1] ?? collectorText) : null,
      creditor: text(ex.parties.creditor_line),
      currentAmount: money(ex.parties.current_amount_line),
      reference: text(ex.parties.reference_line),
    },
    reader,
  };
}

/** The packet: built only from codes, booleans and bounded numbers that plain code decided. */
export function buildPacket(f: Findings, goal: UserGoal): Packet {
  const confirmed = f.deadline.status === "CONFIRMED" && f.deadline.daysLeft !== null;
  const days = confirmed ? Math.max(0, Math.min(DAYS_REMAINING_MAX, f.deadline.daysLeft!)) : null;
  return {
    notice_type: f.noticeType,
    window_open: confirmed && f.deadline.daysLeft! >= 0,
    days_remaining: days,
    not_found: f.items.filter((i) => i.state === "NOT_FOUND_IN_REVIEWED_TEXT").map((i) => i.item),
    debt_category: f.debtCategory,
    user_goal: goal,
  };
}
