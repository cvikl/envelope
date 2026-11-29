// The packet schema. This is the ONLY shape of data that may leave the device.
// Every field is a closed enum, a boolean or a bounded integer. There is no
// unconstrained or user-generated text field of any kind, so there is no field
// in which a name, an address, an account number or a line of the letter could travel.

export const NOTICE_TYPES = [
  "VALIDATION_NOTICE",
  "SETTLEMENT_OFFER",
  "PAYMENT_REMINDER",
  "MENTIONS_EARLIER_LITIGATION",
  "OTHER_COLLECTION_LETTER",
  "UNRESOLVED",
] as const;
export type NoticeType = (typeof NOTICE_TYPES)[number];

/** The federal Regulation F validation-information items Envelope looks for (12 CFR 1006.34(c)). */
export const CHECKLIST_ITEMS = [
  "COLLECTOR_NAME",
  "CREDITOR_NAME",
  "ITEMIZATION_DATE",
  "AMOUNT_ON_ITEMIZATION_DATE",
  "INTEREST_SINCE_ITEMIZATION",
  "FEES_SINCE_ITEMIZATION",
  "PAYMENTS_SINCE_ITEMIZATION",
  "CURRENT_AMOUNT",
  "DISPUTE_END_DATE",
] as const;
export type ChecklistItem = (typeof CHECKLIST_ITEMS)[number];

/** Observed states only. Never "missing", "non-compliant" or "defective". */
export const OBSERVED_STATES = ["FOUND", "NOT_FOUND_IN_REVIEWED_TEXT", "UNRESOLVED", "NOT_APPLICABLE"] as const;
export type ObservedState = (typeof OBSERVED_STATES)[number];

export const DEBT_CATEGORIES = [
  "MEDICAL",
  "CREDIT_CARD",
  "AUTO_LOAN",
  "STUDENT_LOAN",
  "UTILITY",
  "TELECOM",
  "RENT",
  "PERSONAL_LOAN",
  "OTHER",
  "UNRESOLVED",
] as const;
export type DebtCategory = (typeof DEBT_CATEGORIES)[number];

/** The user's goal. Each maps to one CFPB sample letter. */
export const USER_GOALS = [
  "NOT_MY_DEBT",
  "NEED_MORE_INFORMATION",
  "STOP_CONTACTING_ME",
  "CONTACT_MY_LAWYER_ONLY",
  "LIMIT_HOW_YOU_CONTACT_ME",
] as const;
export type UserGoal = (typeof USER_GOALS)[number];

/** Question chips. Each chip is an enum; there is no typed question anywhere in Envelope. */
export const QUESTION_CHIPS = [
  "WHAT_IS_AN_ITEMIZATION_DATE",
  "WHY_ASK_FOR_VERIFICATION",
  "WHAT_HAPPENS_AFTER_I_DISPUTE",
  "HOW_DO_I_SEND_THIS",
] as const;
export type QuestionChip = (typeof QUESTION_CHIPS)[number];

export const DAYS_REMAINING_MAX = 60;
export const PACKET_SCHEMA_ID = "envelope.packet.v1" as const;

export interface Packet {
  schema: typeof PACKET_SCHEMA_ID;
  notice_type: NoticeType;
  /** True only when a printed dispute end date was confirmed by plain code and is today or later. */
  window_open: boolean;
  /** True when the letter prints a dispute end date that plain code confirmed on a visible line. */
  end_date_printed: boolean;
  /** Days from the device date to the confirmed printed end date, 0..60; null when there is no confirmed date. */
  days_remaining: number | null;
  /** Checklist items whose observed state is NOT_FOUND_IN_REVIEWED_TEXT, as codes. */
  not_found: ChecklistItem[];
  debt_category: DebtCategory;
  user_goal: UserGoal;
}

/** The exact allowed key set. Used by the guard; any other key is dropped or refused. */
export const PACKET_KEYS = [
  "schema",
  "notice_type",
  "window_open",
  "end_date_printed",
  "days_remaining",
  "not_found",
  "debt_category",
  "user_goal",
] as const;

/** JSON Schema of the packet, shown on the evidence screen beside the real request body. */
export const PACKET_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...PACKET_KEYS],
  properties: {
    schema: { const: PACKET_SCHEMA_ID },
    notice_type: { enum: [...NOTICE_TYPES] },
    window_open: { type: "boolean" },
    end_date_printed: { type: "boolean" },
    days_remaining: { anyOf: [{ type: "integer", minimum: 0, maximum: DAYS_REMAINING_MAX }, { type: "null" }] },
    not_found: { type: "array", uniqueItems: true, maxItems: CHECKLIST_ITEMS.length, items: { enum: [...CHECKLIST_ITEMS] } },
    debt_category: { enum: [...DEBT_CATEGORIES] },
    user_goal: { enum: [...USER_GOALS] },
  },
} as const;
