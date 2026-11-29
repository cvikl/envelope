import { validatePacket, serializePacket, type Packet } from "./packet";

export interface Identity { name?: string; address?: string; account?: string; email?: string; phone?: string; extra?: string[] }
export type GuardResult = { ok: true; body: string } | { ok: false; reasons: string[] };

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The last check before any cloud call. First the schema, then a second layer that scans
 * the exact outbound string for identity values and for patterns that should never be there.
 * The guard does not trust the model, the UI or the caller.
 */
export function guardOutbound(candidate: unknown, identity: Identity = {}): GuardResult {
  const v = validatePacket(candidate);
  if (!v.ok) return { ok: false, reasons: v.reasons };
  const body = serializePacket(v.packet);
  const reasons = scanForIdentity(body, identity);
  return reasons.length ? { ok: false, reasons } : { ok: true, body };
}

/** Scans any outbound text. Also use it on the full prompt string, not only on the packet. */
export function scanForIdentity(text: string, identity: Identity = {}): string[] {
  const reasons: string[] = [];
  if (/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(text)) reasons.push("an email address pattern is present");
  if (/\d[\d\s().-]{6,}\d/.test(text) && squashDigits(text).some((d) => d.length >= 7)) reasons.push("a long digit string is present");
  if (/\$\s?\d/.test(text)) reasons.push("a currency amount is present");
  const hay = squash(text);
  const values = [identity.name, identity.address, identity.account, identity.email, identity.phone, ...(identity.extra ?? [])].filter((x): x is string => !!x);
  for (const val of values) {
    const needle = squash(val);
    if (needle.length >= 4 && hay.includes(needle)) reasons.push("a saved identity value is present");
    for (const part of val.split(/\s+/).map(squash)) if (part.length >= 5 && hay.includes(part)) reasons.push("part of a saved identity value is present");
  }
  return [...new Set(reasons)];
}

function squashDigits(text: string): string[] {
  return (text.match(/\d[\d\s().-]*\d/g) ?? []).map((m) => m.replace(/\D/g, ""));
}

export type { Packet };
