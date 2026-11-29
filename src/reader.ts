// The first read, on the device. Gemini Nano receives the numbered lines in several small
// structured calls (ONLY_ON_DEVICE), each under the on-device token budget. Plain code then
// checks every answer (decide.ts). Without Nano, the rules-only reader runs and the screen says so.

import type { GenerativeModel } from "firebase/ai";
import { getRuntime } from "./ai";
import type { ChecklistOut, ClassifyOut, DeadlineOut, Extraction, PartiesOut } from "./core/extraction";
import { chunkLines, estimateTokens, formatLine, type Line } from "./core/lines";
import { rulesRead } from "./core/rules-reader";

/** Per call: 4,000-token on-device limit, minus the system prompt and output headroom. */
export const LINE_BUDGET_TOKENS = 2600;

export interface CallTrace {
  task: keyof Extraction;
  inferenceSource: string;
  inputTokensEstimate: number;
  ms: number;
}

async function ask<T>(model: GenerativeModel, lines: Line[], task: keyof Extraction, trace: CallTrace[]): Promise<T> {
  const text = lines.map(formatLine).join("\n");
  const t0 = performance.now();
  const res = await model.generateContent(text);
  const out = JSON.parse(res.response.text()) as T;
  trace.push({ task, inferenceSource: res.response.inferenceSource ?? "unknown", inputTokensEstimate: estimateTokens(text), ms: Math.round(performance.now() - t0) });
  return out;
}

export async function nanoRead(lines: Line[]): Promise<{ extraction: Extraction; trace: CallTrace[] }> {
  const { reader } = await getRuntime();
  const trace: CallTrace[] = [];
  const chunks = chunkLines(lines, LINE_BUDGET_TOKENS);
  // Classification and deadline: the first chunk holds the header and, on one page, the dispute block.
  // For longer pages every chunk is asked and the first confident answer wins.
  const classify = await ask<ClassifyOut>(reader.classify, chunks[0], "classify", trace);
  let deadline: DeadlineOut = { kind: "NONE", line: null, date_as_printed: null };
  for (const c of chunks) {
    const d = await ask<DeadlineOut>(reader.deadline, c, "deadline", trace);
    if (d.kind !== "NONE") {
      deadline = d;
      break;
    }
  }
  const items = new Map<string, ChecklistOut["items"][number]>();
  for (const c of chunks) {
    const r = await ask<ChecklistOut>(reader.checklist, c, "checklist", trace);
    for (const it of r.items) if (!items.has(it.item) || it.state === "FOUND") items.set(it.item, it);
  }
  const parties = await ask<PartiesOut>(reader.parties, chunks[0], "parties", trace);
  if (chunks.length > 1) classify.court_signal_lines = [...new Set(classify.court_signal_lines)];
  return { extraction: { classify, deadline, checklist: { items: [...items.values()] }, parties }, trace };
}

export { rulesRead };
