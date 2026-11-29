import { CHECKLIST_ITEMS, NOTICE_TYPES, DEBT_CATEGORIES, type ChecklistItem, type NoticeType, type DebtCategory, type Packet, type UserGoal } from "./packet";
import { assessDeadline, type CalendarDate, type DeadlineState } from "./dates";

/** What the on-device model is asked to return. Every fact points at a line number. */
export interface LetterRecord {
  notice_type: NoticeType;
  debt_category: DebtCategory;
  dispute_end: { kind: "PRINTED_DATE"; line: number; date_text: string } | { kind: "RULE_ONLY"; line: number } | { kind: "NOT_FOUND" };
  checklist: { item: ChecklistItem; state: "FOUND" | "NOT_FOUND" | "UNRESOLVED"; line: number | null }[];
}

export interface ReviewedFact { item: ChecklistItem; state: "FOUND" | "NOT_FOUND" | "UNRESOLVED" | "NEEDS_REVIEW"; line: number | null }
export interface Reviewed { noticeType: NoticeType; debtCategory: DebtCategory; deadline: DeadlineState & { line?: number }; facts: ReviewedFact[]; problems: string[] }

/**
 * Plain code checks everything the model returned. A line that does not exist, a date that is
 * not on the line it points at, or a value outside the allowed codes becomes "needs review".
 * The model reads. This function decides.
 */
export function reviewRecord(raw: unknown, lines: string[], today: CalendarDate): Reviewed {
  const problems: string[] = [];
  const r = (raw ?? {}) as Partial<LetterRecord>;
  const noticeType = (NOTICE_TYPES as readonly string[]).includes(r.notice_type as string) ? (r.notice_type as NoticeType) : (problems.push("letter type was not an allowed code"), "OTHER_COLLECTION_LETTER" as NoticeType);
  const debtCategory = (DEBT_CATEGORIES as readonly string[]).includes(r.debt_category as string) ? (r.debt_category as DebtCategory) : "UNKNOWN";
  const lineOk = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= lines.length;

  let deadline: Reviewed["deadline"];
  const de = r.dispute_end;
  if (de && de.kind === "PRINTED_DATE") {
    if (!lineOk(de.line)) deadline = { state: "needs_review", reason: "The date points at a line that is not in the letter." };
    else if (typeof de.date_text !== "string" || !norm(lines[de.line - 1]!).includes(norm(de.date_text))) deadline = { state: "needs_review", reason: "The date text is not on the line it points at." };
    else deadline = { ...assessDeadline(de.date_text, today), line: de.line };
  } else if (de && de.kind === "RULE_ONLY") {
    deadline = { state: "needs_review", reason: "The letter gives a 30-day rule and no printed end date. Count from the day you received it.", line: lineOk(de.line) ? de.line : undefined };
  } else deadline = { state: "needs_review", reason: "No dispute end date was found in the reviewed text." };

  const seen = new Map<ChecklistItem, ReviewedFact>();
  for (const c of Array.isArray(r.checklist) ? r.checklist : []) {
    if (!(CHECKLIST_ITEMS as readonly string[]).includes(c?.item as string)) continue; // invented items are dropped
    const state = c.state === "FOUND" ? (lineOk(c.line) ? "FOUND" : "NEEDS_REVIEW") : c.state === "NOT_FOUND" ? "NOT_FOUND" : "UNRESOLVED";
    if (state === "NEEDS_REVIEW") problems.push(`${c.item} points at a line that is not in the letter`);
    seen.set(c.item, { item: c.item, state, line: lineOk(c.line) ? c.line : null });
  }
  const facts = CHECKLIST_ITEMS.map((item) => seen.get(item) ?? { item, state: "UNRESOLVED" as const, line: null });
  return { noticeType, debtCategory, deadline, facts, problems };
}

/** The packet is built from the reviewed result only. Nothing from the letter text is copied in. */
export function buildPacket(rev: Reviewed, goal: UserGoal): Packet {
  const d = rev.deadline;
  const c = d.state === "confirmed" ? d : null;
  return {
    notice_type: rev.noticeType,
    window_open: c ? c.windowOpen : false,
    days_remaining: c ? Math.min(60, c.daysRemaining) : 0,
    items_not_found: rev.facts.filter((f) => f.state === "NOT_FOUND").map((f) => f.item),
    debt_category: rev.debtCategory,
    user_goal: goal,
  };
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
