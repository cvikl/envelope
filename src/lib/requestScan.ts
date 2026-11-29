// The network-boundary scan. Runs on the exact request body the Firebase AI Logic SDK hands to
// fetch, after the core's guard (src/core/guard.ts) has passed the packet. A second, independent
// layer: it also checks every line of the letter and the details typed for the reply.

import { CHECKLIST_ITEMS, DEBT_CATEGORIES, NOTICE_TYPES, USER_GOALS } from "../core/packet";
import { cloudPrompt, chipPrompt, optionsPrompt, QUESTION_CHIPS, chipLabel } from "../core/prompts";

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

// Words that appear in our own fixed instructions or in the packet's codes: when one of them
// appears in a request it is ours, not the user's, so the word-level check skips it. Whole
// values, numbers, amounts, e-mails and phone numbers are still checked in full.
const FIXED_WORDS = new Set(
  [cloudPrompt(""), chipPrompt("", "WHAT_IS_THIS_LETTER"), optionsPrompt(""), ...QUESTION_CHIPS.map(chipLabel), ...NOTICE_TYPES, ...CHECKLIST_ITEMS, ...DEBT_CATEGORIES, ...USER_GOALS, ...QUESTION_CHIPS, "systemInstruction contents parts text role user model generationConfig temperature maxOutputTokens tools googleSearch"]
    .join(" ")
    .split(/[^A-Za-z]+/)
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= 4),
);
