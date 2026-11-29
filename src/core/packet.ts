// The only thing that may leave the browser. Enums, a boolean and a bounded integer.
// There is no field that accepts free text, so a name, an address, an account number
// or a line of the letter has nowhere to travel.

export const NOTICE_TYPES = ["VALIDATION_NOTICE", "SETTLEMENT_OFFER", "PAYMENT_REMINDER", "OTHER_COLLECTION_LETTER"] as const;
export const CHECKLIST_ITEMS = ["ITEMIZATION", "ITEMIZATION_DATE", "CURRENT_AMOUNT", "DISPUTE_END_DATE", "COLLECTOR_NAME", "CREDITOR_NAME"] as const;
export const DEBT_CATEGORIES = ["MEDICAL", "CREDIT_CARD", "LOAN", "UTILITY", "TELECOM", "OTHER", "UNKNOWN"] as const;
export const USER_GOALS = ["DO_NOT_RECOGNISE", "NEED_MORE_INFORMATION", "STOP_CONTACT", "HOW_TO_CONTACT_ME"] as const;

export type NoticeType = (typeof NOTICE_TYPES)[number];
export type ChecklistItem = (typeof CHECKLIST_ITEMS)[number];
export type DebtCategory = (typeof DEBT_CATEGORIES)[number];
export type UserGoal = (typeof USER_GOALS)[number];

export interface Packet {
  notice_type: NoticeType;
  window_open: boolean;
  days_remaining: number; // integer, 0 to 60
  items_not_found: ChecklistItem[];
  debt_category: DebtCategory;
  user_goal: UserGoal;
}

const KEYS = ["notice_type", "window_open", "days_remaining", "items_not_found", "debt_category", "user_goal"] as const;
export const MAX_DAYS = 60;

export type Validation = { ok: true; packet: Packet } | { ok: false; reasons: string[] };

/** Strict validation. Unknown keys, wrong types and out-of-range values all fail. */
export function validatePacket(input: unknown): Validation {
  const reasons: string[] = [];
  if (typeof input !== "object" || input === null || Array.isArray(input)) return { ok: false, reasons: ["packet is not an object"] };
  const o = input as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!(KEYS as readonly string[]).includes(k)) reasons.push(`unknown field "${k}"`);
  for (const k of KEYS) if (!(k in o)) reasons.push(`missing field "${k}"`);
  const isOneOf = (v: unknown, list: readonly string[]) => typeof v === "string" && list.includes(v);
  if ("notice_type" in o && !isOneOf(o.notice_type, NOTICE_TYPES)) reasons.push("notice_type is not an allowed code");
  if ("window_open" in o && typeof o.window_open !== "boolean") reasons.push("window_open is not a boolean");
  if ("days_remaining" in o && !(Number.isInteger(o.days_remaining) && (o.days_remaining as number) >= 0 && (o.days_remaining as number) <= MAX_DAYS))
    reasons.push(`days_remaining is not an integer from 0 to ${MAX_DAYS}`);
  if ("items_not_found" in o) {
    const v = o.items_not_found;
    if (!Array.isArray(v)) reasons.push("items_not_found is not a list");
    else {
      if (v.some((x) => !isOneOf(x, CHECKLIST_ITEMS))) reasons.push("items_not_found holds a value that is not an allowed code");
      if (new Set(v).size !== v.length) reasons.push("items_not_found holds a duplicate");
    }
  }
  if ("debt_category" in o && !isOneOf(o.debt_category, DEBT_CATEGORIES)) reasons.push("debt_category is not an allowed code");
  if ("user_goal" in o && !isOneOf(o.user_goal, USER_GOALS)) reasons.push("user_goal is not an allowed code");
  return reasons.length ? { ok: false, reasons } : { ok: true, packet: o as unknown as Packet };
}

/** Canonical serialisation, fixed key order. This exact string is what the cloud prompt contains. */
export function serializePacket(p: Packet): string {
  return JSON.stringify({
    notice_type: p.notice_type, window_open: p.window_open, days_remaining: p.days_remaining,
    items_not_found: [...p.items_not_found].sort(), debt_category: p.debt_category, user_goal: p.user_goal,
  });
}
