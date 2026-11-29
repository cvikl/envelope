// The guard. Plain code, runs before every cloud-capable call and again on the exact
// request body at the network boundary. It does not trust any model.
//
// Layer 1: the packet must match the compiled schema exactly (keys, enums, booleans, bounds).
// Layer 2: the serialised request is scanned for the user's saved details (allowing for
//          spacing, case and partial numbers), long digit strings, e-mail addresses, phone
//          numbers and any line of the letter itself.

import { CHIP_SYSTEM, EXPLAIN_SYSTEM, OPTION_SYSTEM } from "./prompts";
import {
  CHECKLIST_ITEMS,
  DAYS_REMAINING_MAX,
  DEBT_CATEGORIES,
  NOTICE_TYPES,
  PACKET_KEYS,
  USER_GOALS,
  QUESTION_CHIPS,
  OBSERVED_STATES,
  type Packet,
} from "./schema";

export interface GuardResult {
  ok: boolean;
  /** Plain-words reasons, shown on screen when a request is blocked. */
  reasons: string[];
  /** Keys that were present but are not part of the schema (dropped, never sent). */
  dropped: string[];
}

const inList = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

/** Builds a clean packet from anything: unknown keys are dropped, every value is checked. */
export function checkPacket(input: unknown): { packet: Packet | null } & GuardResult {
  const reasons: string[] = [];
  const dropped: string[] = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, packet: null, reasons: ["The packet is not an object."], dropped };
  }
  const o = input as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!(PACKET_KEYS as readonly string[]).includes(k)) dropped.push(k);

  if (!inList(NOTICE_TYPES, o.notice_type)) reasons.push("Notice type is not an allowed code.");
  if (typeof o.window_open !== "boolean") reasons.push("Window open must be true or false.");
  const d = o.days_remaining;
  if (!(d === null || (Number.isInteger(d) && (d as number) >= 0 && (d as number) <= DAYS_REMAINING_MAX))) {
    reasons.push(`Days remaining must be a whole number from 0 to ${DAYS_REMAINING_MAX}, or empty.`);
  }
  const nf = o.not_found;
  if (!Array.isArray(nf) || nf.length > CHECKLIST_ITEMS.length || new Set(nf).size !== nf.length || !nf.every((x) => inList(CHECKLIST_ITEMS, x))) {
    reasons.push("Items not found must be a list of allowed checklist codes, each once.");
  }
  if (!inList(DEBT_CATEGORIES, o.debt_category)) reasons.push("Debt category is not an allowed code.");
  if (!inList(USER_GOALS, o.user_goal)) reasons.push("Goal is not an allowed code.");
  // Consistency rules: plain code, not trust.
  if (o.window_open === true && d === null) reasons.push("Window can only be open with a confirmed printed end date.");

  if (reasons.length) return { ok: false, packet: null, reasons, dropped };
  const packet: Packet = {
    notice_type: o.notice_type as Packet["notice_type"],
    window_open: o.window_open as boolean,
    days_remaining: d as number | null,
    not_found: [...(nf as Packet["not_found"])].sort((a, b) => CHECKLIST_ITEMS.indexOf(a) - CHECKLIST_ITEMS.indexOf(b)),
    debt_category: o.debt_category as Packet["debt_category"],
    user_goal: o.user_goal as Packet["user_goal"],
  };
  return { ok: true, packet, reasons, dropped };
}

/** Values that must never appear in a request: what the user typed for the letter, and what the letter says. */
export interface Secrets {
  savedDetails: string[];
  letterLines: string[];
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const digitsOnly = (s: string) => s.replace(/\D/g, "");

/**
 * Scans a serialised request body. Returns plain-words reasons; empty means clean.
 * The request body consists of fixed instructions written by us plus the packet, so any hit is a leak.
 */
export function scanRequest(body: string, secrets: Secrets): string[] {
  const reasons: string[] = [];
  const flat = squash(body);
  const bodyDigits = body.match(/\d+/g) ?? [];

  for (const raw of secrets.savedDetails) {
    const v = raw.trim();
    if (!v) continue;
    const sq = squash(v);
    // Whole value, spacing and case ignored.
    if (sq.length >= 4 && flat.includes(sq)) reasons.push("A detail you entered for the letter appears in the request.");
    // Each word of a name or address (3+ letters, not a common word).
    for (const w of v.split(/[\s,.;:/#-]+/)) {
      const ws = squash(w);
      if (ws.length >= 4 && !/^\d+$/.test(ws) && !COMMON.has(ws) && !FIXED_WORDS.has(ws) && new RegExp(`(^|[^a-z])${ws}([^a-z]|$)`).test(body.toLowerCase())) {
        reasons.push("A word from your saved details appears in the request.");
        break;
      }
    }
    // Partial numbers: any 4+ digit run from a saved value.
    const dv = digitsOnly(v);
    if (dv.length >= 4) {
      for (let i = 0; i + 4 <= dv.length; i++) {
        const part = dv.slice(i, i + 4);
        if (bodyDigits.some((run) => run.includes(part))) {
          reasons.push("Part of a number you entered appears in the request.");
          break;
        }
      }
    }
  }

  for (const line of secrets.letterLines) {
    const sq = squash(line);
    if (sq.length >= 16 && flat.includes(sq)) {
      reasons.push("A line of the letter appears in the request.");
      break;
    }
  }

  if (bodyDigits.some((run) => run.length >= 5)) reasons.push("A long number appears in the request.");
  if (/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(body)) reasons.push("An e-mail address appears in the request.");
  if (/(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}/.test(body)) reasons.push("A phone number appears in the request.");
  if (/\$\s?\d/.test(body)) reasons.push("An amount of money appears in the request.");
  return [...new Set(reasons)];
}

// Words that appear in our own fixed instructions and in addresses; they are not identifying on their own.
const COMMON = new Set(
  "street avenue road drive lane suite apartment unit box debt letter notice collector creditor dispute days with from your this that have will what about account amount since date name state city court phone mail email".split(" "),
);

// Words that are in our own fixed instructions or in the packet's codes: when one of them
// appears in a request it is ours, not the user's, so the word-level check skips it. Whole
// values, numbers, amounts, e-mails and phone numbers are still checked in full.
const FIXED_WORDS = new Set(
  [EXPLAIN_SYSTEM, OPTION_SYSTEM, CHIP_SYSTEM, "Packet Question Option", ...NOTICE_TYPES, ...CHECKLIST_ITEMS, ...DEBT_CATEGORIES, ...USER_GOALS, ...QUESTION_CHIPS, ...OBSERVED_STATES]
    .join(" ")
    .split(/[^A-Za-z]+/)
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= 4),
);
