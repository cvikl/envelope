// The register: Envelope's built-in entries of official CFPB guidance (src/lib/guidance.ts), each
// with its source. On the free plan (no Search grounding) Gemini in the cloud explains the rules
// from these entries only and cites an entry after every sentence; plain code then keeps a sentence
// as guidance only when it cites an entry that exists, and shows that entry's source (30 Nov 2026).
// The entries are public CFPB text plus values already in the packet, so nothing new leaves.

import type { Packet } from "../core/packet";
import { CHIP_LOCAL, GUIDANCE_READ_ON, officialGuidance, type GuidancePoint } from "./guidance";
import type { GateResult, GatedSegment, Source } from "./grounding";

export interface Entry extends GuidancePoint { id: string }

/** The entries that match the packet. `window_open` is true only for a confirmed date (buildPacket). */
export function registerFor(p: Packet): Entry[] {
  const pts = [...officialGuidance(p, p.window_open), CHIP_LOCAL.WHAT_HAPPENS_IF_I_DISPUTE, CHIP_LOCAL.WHAT_IF_THE_WINDOW_HAS_CLOSED];
  return pts.map((pt, i) => ({ ...pt, id: `R${i + 1}` }));
}

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return null; } };
// publisher null: the panel then shows the CFPB page title; host() keeps the domain check in tests.
export const entryHost = (e: Entry) => host(e.url);
const toSource = (e: Entry): Source => ({ publisher: null, title: e.source, uri: e.url, approved: true });

/** One sentence per line, each ending with its entry ids in brackets: "... [R2]" or "... [R1, R3]". */
export function citeGate(answer: string, entries: Entry[], retrievedOn: string = GUIDANCE_READ_ON): GateResult {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const operative: GatedSegment[] = [];
  const general: GatedSegment[] = [];
  for (const raw of answer.split(/\n+/)) {
    const line = raw.replace(/^\s*([-*•]|\d+[.)])\s+/, "").replace(/\*\*/g, "").trim();
    if (!line) continue;
    const m = line.match(/^(.*?)\s*\[\s*(R\d+(?:\s*[,;]\s*R\d+)*)\s*\]\s*\.?$/);
    const ids = m ? m[2]!.split(/\s*[,;]\s*/) : [];
    const found = ids.map((id) => byId.get(id)).filter((e): e is Entry => !!e);
    const t0 = (m ? m[1]! : line).trim();
    const text = /[.!?]$/.test(t0) ? t0 : `${t0}.`;
    if (found.length && found.length === ids.length) operative.push({ text, sources: found.map(toSource), operative: true });
    else general.push({ text, sources: [], operative: false });
  }
  return { operative, general, sources: operative.flatMap((s) => s.sources), status: operative.length ? "ok" : "no-approved-source", searchEntryPointHtml: null, retrievedOn };
}
