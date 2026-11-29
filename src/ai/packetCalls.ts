// The only file that calls chipModel, optionsModel and explainModel. Every function takes the
// `body` string returned by guardOutbound (src/core/guard.ts) as its only data argument. Before
// each call the full prompt string is scanned with scanForIdentity; on any hit the call is blocked
// and the reason is shown. src/lib/evidence.ts scans the real request body again at the network
// boundary, so the guard runs twice: on what we build, and on what the SDK actually sends.

import { scanForIdentity, type Identity } from "../core/guard";
import { chipPrompt, cloudPrompt, optionsPrompt, type QuestionChip } from "../core/prompts";
import { deviceDate } from "../lib/findDates";
import { withRetry, type FailureKind } from "../lib/errors";
import { gate, type GateResult } from "../lib/grounding";
import { refusedWording } from "../lib/wording";
import { chipModel, cloudPolicy, explainModel, optionsModel } from "./firebase";

let identity: Identity = {};
/** The values the scan looks for: the letter's marked identity and what the user typed locally. */
export const setScanIdentity = (id: Identity) => (identity = id);

export class Blocked extends Error {}

function scanned(prompt: string): string {
  const hits = scanForIdentity(prompt, identity);
  if (hits.length) throw new Blocked(`Blocked before sending: ${hits.join("; ")}.`);
  return prompt;
}

async function cloudAllowed(): Promise<void> {
  const p = await cloudPolicy();
  if (!p.configured) throw new Error("The cloud is not set up in this copy of Envelope.");
  if (!p.enabled) throw new Error("The cloud is switched off right now (Remote Config). Everything on this device still works.");
}

export interface ModelText {
  text: string;
  inferenceSource: string;
}

export interface Explanation {
  gate: GateResult;
  inferenceSource: string;
}

/** ONLY_IN_CLOUD with Grounding with Google Search. */
export async function explainRules(body: string, onRetry?: (n: number, k: FailureKind) => void): Promise<Explanation> {
  await cloudAllowed();
  const prompt = scanned(cloudPrompt(body));
  const res = await withRetry(() => explainModel.generateContent(prompt), { onRetry });
  const r = res.response;
  const g = gate(r.text(), r.candidates?.[0]?.groundingMetadata, deviceDate());
  // Sentences that break the wording rules are removed, whatever their source.
  g.operative = g.operative.filter((s) => !refusedWording(s.text));
  g.general = g.general.filter((s) => !refusedWording(s.text));
  if (!g.operative.length && g.status === "ok") g.status = "no-approved-source";
  return { gate: g, inferenceSource: r.inferenceSource ?? "in_cloud" };
}

/** PREFER_IN_CLOUD. Offline it falls back to the device, which is safe: the input is the packet. */
export async function explainOptions(body: string): Promise<ModelText> {
  const prompt = scanned(optionsPrompt(body));
  const res = await withRetry(() => optionsModel.generateContent(prompt));
  return checked({ text: res.response.text(), inferenceSource: res.response.inferenceSource ?? "unknown" });
}

/** PREFER_ON_DEVICE. The input is the packet and a fixed question, so the cloud fallback is safe. */
export async function answerChip(body: string, chip: QuestionChip): Promise<ModelText> {
  const prompt = scanned(chipPrompt(body, chip));
  const res = await withRetry(() => chipModel.generateContent(prompt));
  return checked({ text: res.response.text(), inferenceSource: res.response.inferenceSource ?? "unknown" });
}

function checked(t: ModelText): ModelText {
  const hit = refusedWording(t.text);
  if (hit) throw new Error(`The model's answer used wording Envelope never shows ("${hit}"), so the built-in CFPB text is shown instead.`);
  return t;
}
