// Cloud-capable calls. Each takes ONLY the approved packet (and an enum). The guard checks the
// packet before the call; evidence.ts checks the real request body at the network boundary.

import { getRuntime } from "./ai";
import { deviceDate } from "./core/dates";
import { withRetry } from "./core/errors";
import { gate, type GateResult } from "./core/grounding";
import { checkPacket, scanRequest, type Secrets } from "./core/guard";
import { chipUser, explainUser, optionUser } from "./core/prompts";
import type { Packet, QuestionChip, UserGoal } from "./core/schema";
import { refusedWording } from "./core/wording";

export interface ModelText {
  text: string;
  inferenceSource: string;
}

function guarded(p: Packet, user: string, secrets: Secrets): void {
  const g = checkPacket(p);
  if (!g.ok) throw new Error(`Request blocked by the guard: ${g.reasons.join(" ")}`);
  const hits = scanRequest(user, secrets);
  if (hits.length) throw new Error(`Request blocked by the guard: ${hits.join(" ")}`);
}

export async function explain(p: Packet, secrets: Secrets, onRetry?: (n: number) => void): Promise<{ gate: GateResult; inferenceSource: string; raw: string }> {
  const rt = await getRuntime();
  const user = explainUser(p);
  guarded(p, user, secrets);
  const res = await withRetry(() => rt.explain().generateContent(user), { onRetry });
  const r = res.response;
  const raw = r.text();
  const g = gate(raw, r.candidates?.[0]?.groundingMetadata, deviceDate());
  // Sentences that break the wording rules are removed from both lists, whatever their source.
  g.operative = g.operative.filter((s) => !refusedWording(s.text));
  g.general = g.general.filter((s) => !refusedWording(s.text));
  if (!g.operative.length && g.status === "ok") g.status = "no-approved-source";
  return { gate: g, inferenceSource: r.inferenceSource ?? "in_cloud", raw };
}

export async function explainOption(p: Packet, goal: UserGoal, secrets: Secrets): Promise<ModelText> {
  const rt = await getRuntime();
  const user = optionUser(p, goal);
  guarded(p, user, secrets);
  const res = await withRetry(() => rt.option().generateContent(user));
  return checked({ text: res.response.text(), inferenceSource: res.response.inferenceSource ?? "unknown" });
}

export async function answerChip(p: Packet, chip: QuestionChip, secrets: Secrets, allowCloud: boolean): Promise<ModelText> {
  const rt = await getRuntime();
  const user = chipUser(p, chip);
  guarded(p, user, secrets);
  const res = await withRetry(() => rt.chip(allowCloud).generateContent(user));
  return checked({ text: res.response.text(), inferenceSource: res.response.inferenceSource ?? "unknown" });
}

function checked(t: ModelText): ModelText {
  const hit = refusedWording(t.text);
  if (hit) throw new Error(`Model text refused by the wording rules ("${hit}")`);
  return t;
}
