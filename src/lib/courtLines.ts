// Court-document stop. Deterministic signals decide. The on-device model may ADD a signal,
// but it is never the only basis for the stop.

import type { Line } from "./lines";

export type CourtState = "STOP" | "REVIEW" | "CLEAR";

export interface CourtSignal {
  kind: string;
  line: number;
  strong: boolean;
}

const RULES: { kind: string; re: RegExp; strong: boolean }[] = [
  { kind: "court name or caption", re: /\b(in the\s+)?(superior|district|circuit|county|municipal|justice|magistrate|civil|small claims|common pleas)\s+court\b|\bcourt of\b/i, strong: true },
  { kind: "case or docket number", re: /\b(case|docket|index|cause|civil action)\s*(no\.?|number|#)\s*[:#]?\s*[A-Z0-9-]{3,}/i, strong: true },
  { kind: "summons", re: /\bsummons\b/i, strong: true },
  { kind: "plaintiff or defendant", re: /\bplaintiffs?\b|\bdefendants?\b/i, strong: false },
  { kind: "filing or hearing", re: /\b(hearing (is|has been|will be) (set|scheduled|held)|date of (the )?hearing|hearing date|filed with the (court|clerk)|complaint (is|has been) filed|notice of (hearing|filing))\b/i, strong: false },
  { kind: "service instructions", re: /\b(you have been served|service of process|proof of service)\b/i, strong: false },
  { kind: "answer deadline", re: /\b(file|serve)\s+(a\s+)?(written\s+)?(answer|response)\b|\bdefault judgment (may|will) be entered\b/i, strong: false },
];

export function courtSignals(lines: Line[]): CourtSignal[] {
  const out: CourtSignal[] = [];
  for (const l of lines) for (const r of RULES) if (r.re.test(l.text)) out.push({ kind: r.kind, line: l.n, strong: r.strong });
  return out;
}

/**
 * STOP when a summons appears, when one strong signal and any second signal appear, when three
 * different weak kinds appear, or when the on-device model points at a line that carries a
 * deterministic signal. REVIEW (the user must confirm before going on) when one other signal kind
 * appears alone. CLEAR otherwise.
 */
export function courtDecision(lines: Line[], modelLines: number[] = []): { state: CourtState; signals: CourtSignal[] } {
  const signals = courtSignals(lines);
  const kinds = new Set(signals.map((s) => s.kind));
  const strong = signals.some((s) => s.strong);
  if ((strong && kinds.size >= 2) || kinds.size >= 3 || kinds.has("summons")) return { state: "STOP", signals };
  if (kinds.size >= 1) {
    // The on-device model may add a signal: when it points at a line that also carries a
    // deterministic signal, the case stops. It never stops a page on its own.
    const modelBacked = modelLines.some((n) => signals.some((s) => s.line === n));
    return { state: modelBacked ? "STOP" : "REVIEW", signals };
  }
  return { state: "CLEAR", signals };
}

export const COURT_STOP_MESSAGE =
  "Envelope detected signals that this may be a court document. It will not prepare a debt collection reply. Review every date shown and seek qualified help promptly.";
export const COURT_HELP_URL = "https://www.lawhelp.org/";
export const CAPTURE_WARNING =
  "If this document mentions a court, lawsuit, summons, hearing, case number or response deadline, Envelope is not the right tool.";
