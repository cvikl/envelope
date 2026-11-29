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
    notice_type: "OTHER_COLLECTION_LETTER",
    debt_category: "UNKNOWN",
    dispute_end: d.found ? { kind: "PRINTED_DATE", line: d.line, date_text: d.date_text } : { kind: "NOT_FOUND" },
    checklist: CHECKLIST_ITEMS.map((item) => ({ item, state: "UNRESOLVED" as const, line: null })),
  };
  return { raw, source: "rules", ms: Math.round(performance.now() - t0) };
}
