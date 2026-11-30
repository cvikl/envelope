// The on-device read. The letter text is passed to readModel (ONLY_ON_DEVICE) and to nothing
// else. If Gemini Nano is not ready, Envelope says so and uses the rules-only reader instead,
// labelled "Fixed rules on this device", never "On this device".

import type { LetterRecord } from "../core/record";
import { onDevicePrompt } from "../core/prompts";
import { rulesOnlyDeadline } from "../core/rulesBaseline";
import { CHECKLIST_ITEMS } from "../core/packet";
import { readModel } from "./firebase";

export interface ReadResult {
  raw: unknown;
  /** "on_device" from the SDK's inference-source report, or "rules" for the fallback. */
  source: "on_device" | "in_cloud" | "rules" | "unknown";
  ms: number;
  error?: string;
}

export async function readOnDevice(lines: string[]): Promise<ReadResult> {
  const t0 = performance.now();
  const res = await readModel.generateContent(onDevicePrompt(lines));
  const text = res.response.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = text; // reviewRecord turns anything unparseable into "Needs review"
  }
  const src = res.response.inferenceSource;
  return { raw, source: src === "on_device" || src === "in_cloud" ? src : "unknown", ms: Math.round(performance.now() - t0) };
}

/** The rules-only reader shaped as a record: deadline only, every checklist item unresolved. */
export function readWithRules(lines: string[]): ReadResult {
  const t0 = performance.now();
  const d = rulesOnlyDeadline(lines);
  const raw: LetterRecord = {
    notice_type: rulesNoticeType(lines),
    debt_category: rulesDebtCategory(lines),
    dispute_end: d.found ? { kind: "PRINTED_DATE", line: d.line, date_text: d.date_text } : { kind: "NOT_FOUND" },
    checklist: CHECKLIST_ITEMS.map((item) => ({ item, state: "UNRESOLVED" as const, line: null })),
  };
  return { raw, source: "rules", ms: Math.round(performance.now() - t0) };
}

// Plain keywords for the two codes the rules reader used to leave as OTHER / UNKNOWN (30 Nov 2026).
// They only name the kind of letter and debt; they never touch the deadline.
export function rulesNoticeType(lines: string[]): LetterRecord["notice_type"] {
  const t = lines.join(" ");
  if (/\b(settle|settlement|offer to accept|accept \$)/i.test(t) && !/\byou (can|may) dispute\b/i.test(t)) return "SETTLEMENT_OFFER";
  if (/\bdisput/i.test(t) && /\b(debt collector|collect|collecting|collection|validity|validation|verification)\b/i.test(t)) return "VALIDATION_NOTICE";
  if (/\b(payment|amount) (is )?(due|overdue|past due)\b|\breminder\b/i.test(t)) return "PAYMENT_REMINDER";
  return "OTHER_COLLECTION_LETTER";
}

export function rulesDebtCategory(lines: string[]): LetterRecord["debt_category"] {
  const t = lines.join(" ");
  if (/\b(medical|hospital|clinic|health|physician|dental|ambulance)\b/i.test(t)) return "MEDICAL";
  if (/\b(credit card|card account|visa|mastercard)\b/i.test(t)) return "CREDIT_CARD";
  if (/\b(loan|lender|lending|mortgage|auto finance)\b/i.test(t)) return "LOAN";
  if (/\b(electric|energy|water|gas|utility|utilities|power)\b/i.test(t)) return "UTILITY";
  if (/\b(wireless|mobile|phone|telecom|broadband|internet|cable)\b/i.test(t)) return "TELECOM";
  return "UNKNOWN";
}
