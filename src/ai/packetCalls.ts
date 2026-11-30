// The only file that calls chipModel, optionsModel and explainModel. Every function takes the
// `body` string returned by guardOutbound (src/core/guard.ts) as its only data argument. Before
// each call the full prompt string is scanned with scanForIdentity; on any hit the call is blocked
// and the reason is shown. src/lib/evidence.ts scans the real request body again at the network
// boundary, so the guard runs twice: on what we build, and on what the SDK actually sends.

import { guardOutbound, scanForIdentity, type Identity } from "../core/guard";
import { chipPrompt, cloudPrompt, optionsPrompt, registerPrompt, type QuestionChip } from "../core/prompts";
import { citeGate, registerFor } from "../lib/register";
import type { Packet } from "../core/packet";
import { CHECKLIST_ITEMS, DEBT_CATEGORIES, NOTICE_TYPES, USER_GOALS } from "../core/packet";
import { deviceDate } from "../lib/findDates";
import { withRetry, type FailureKind } from "../lib/errors";
import { gate, type GateResult } from "../lib/grounding";
import { refusedWording } from "../lib/wording";
import { chipModel, cloudPolicy, deviceStatus, explainModel, GROUNDED, optionsModel } from "./firebase";

let identity: Identity = {};

// Words of our own fixed prompts. A word such as "State" in "100 State Street" is also in the
// prompt ("state law"), so the part-by-part identity scan would block every call. Such words are
// removed from the identity values before the scan; whole values, numbers, amounts and e-mails
// are still checked, and the network-boundary scan (src/lib/evidence.ts) checks again.
const PROMPT_WORDS = new Set(
  [cloudPrompt(""), registerPrompt("", [true, false].flatMap((w) => registerFor({ notice_type: "VALIDATION_NOTICE", window_open: w, days_remaining: 1, items_not_found: ["ITEMIZATION"], debt_category: "UNKNOWN", user_goal: "STOP_CONTACT" } as Packet))), chipPrompt("", "WHAT_IS_THIS_LETTER"), chipPrompt("", "WHAT_HAPPENS_IF_I_DISPUTE"), chipPrompt("", "WHAT_IF_THE_WINDOW_HAS_CLOSED"), chipPrompt("", "WHAT_SHOULD_I_KEEP"), optionsPrompt(""), ...NOTICE_TYPES, ...CHECKLIST_ITEMS, ...DEBT_CATEGORIES, ...USER_GOALS]
    .join(" ").toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 5),
);
const strip = (v?: string) => v?.split(/\s+/).filter((w) => !PROMPT_WORDS.has(w.toLowerCase().replace(/[^a-z]/g, ""))).join(" ") || undefined;

/** The values the scan looks for: the letter's marked identity and what the user typed locally. */
export const setScanIdentity = (id: Identity) =>
  (identity = { name: strip(id.name), address: strip(id.address), account: id.account, email: id.email, phone: id.phone, extra: (id.extra ?? []).map(strip).filter((x): x is string => !!x) });

export class Blocked extends Error {}

/** The guard runs again immediately before every call: the body must be exactly what guardOutbound makes of it. */
function guarded(body: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Blocked("Blocked before sending: the packet is not valid JSON.");
  }
  const g = guardOutbound(parsed, identity);
  if (!g.ok) throw new Blocked(`Blocked before sending: ${g.reasons.join("; ")}.`);
  if (g.body !== body) throw new Blocked("Blocked before sending: the packet is not in its checked form.");
  return g.body;
}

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
  // Free build: Gemini explains from the register of official CFPB guidance and cites an entry per sentence.
  if (!GROUNDED) {
    const b = guarded(body);
    const entries = registerFor(JSON.parse(b) as Packet);
    const res = await withRetry(() => explainModel.generateContent(scanned(registerPrompt(b, entries))), { onRetry });
    const g = citeGate(res.response.text(), entries);
    g.operative = g.operative.filter((s) => !refusedWording(s.text));
    g.general = g.general.filter((s) => !refusedWording(s.text));
    if (!g.operative.length) g.status = "no-approved-source";
    return { gate: g, inferenceSource: res.response.inferenceSource ?? "in_cloud" };
  }
  const prompt = scanned(cloudPrompt(guarded(body)));
  const res = await withRetry(() => explainModel.generateContent(prompt), { onRetry });
  const r = res.response;
  const g = gate(r.text(), r.candidates?.[0]?.groundingMetadata, deviceDate());
  // Sentences that break the wording rules are removed, whatever their source.
  g.operative = dedupe(g.operative.filter((s) => !refusedWording(s.text)));
  g.general = dedupe(g.general.filter((s) => !refusedWording(s.text)));
  if (!g.operative.length && g.status === "ok") g.status = "no-approved-source";
  return { gate: g, inferenceSource: r.inferenceSource ?? "in_cloud" };
}

/** PREFER_IN_CLOUD. Offline it falls back to the device, which is safe: the input is the packet. */
export async function explainOptions(body: string): Promise<ModelText> {
  await cloudAllowed();
  const prompt = scanned(optionsPrompt(guarded(body)));
  const res = await withRetry(() => optionsModel.generateContent(prompt));
  return checked({ text: res.response.text(), inferenceSource: res.response.inferenceSource ?? "unknown" });
}

/** PREFER_ON_DEVICE. The input is the packet and a fixed question, so the cloud fallback is safe. */
export async function answerChip(body: string, chip: QuestionChip): Promise<ModelText> {
  // With the cloud switched off, a chip may run only if Gemini Nano is on this device.
  try {
    await cloudAllowed();
  } catch (e) {
    if ((await deviceStatus()) !== "available") throw e;
  }
  const prompt = scanned(chipPrompt(guarded(body), chip));
  const res = await withRetry(() => chipModel.generateContent(prompt));
  return checked({ text: res.response.text(), inferenceSource: res.response.inferenceSource ?? "unknown" });
}

/** Grounding supports can overlap ("A" and "A, B"): keep only segments not contained in a longer one. */
function dedupe<T extends { text: string }>(segs: T[]): T[] {
  const norm = (x: string) => x.replace(/\*\*/g, "").trim();
  return segs.filter((s, i) => !segs.some((o, j) => j !== i && norm(o.text).length > norm(s.text).length && norm(o.text).includes(norm(s.text))));
}

function checked(t: ModelText): ModelText {
  const hit = refusedWording(t.text);
  if (hit) throw new Error(`The model's answer used wording Envelope never shows ("${hit}"), so the built-in CFPB text is shown instead.`);
  return t;
}
