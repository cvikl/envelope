// The grounded-source gate. It works on Google's grounding metadata, not on the prose:
// each supported segment of the answer is mapped to the chunks it rests on, the publisher
// behind each chunk is resolved, and a segment stands as operative guidance only when at least
// one of its sources is on the approved list.

export const APPROVED_PUBLISHERS = ["consumerfinance.gov", "ftc.gov", "ecfr.gov", "federalregister.gov", "usa.gov"] as const;

export interface GroundingChunkLike {
  web?: { uri?: string; title?: string; domain?: string };
}
export interface GroundingSupportLike {
  segment?: { text?: string; startIndex?: number; endIndex?: number; partIndex?: number };
  groundingChunkIndices?: number[];
}
export interface GroundingMetadataLike {
  groundingChunks?: GroundingChunkLike[];
  groundingSupports?: GroundingSupportLike[];
  searchEntryPoint?: { renderedContent?: string };
  webSearchQueries?: string[];
}

export interface Source {
  publisher: string | null;
  title: string;
  uri: string;
  approved: boolean;
}

export interface GatedSegment {
  text: string;
  sources: Source[];
  operative: boolean;
}

export interface GateResult {
  operative: GatedSegment[];
  general: GatedSegment[];
  sources: Source[];
  /** "ok" when at least one operative segment exists; otherwise the deterministic panel carries the content. */
  status: "ok" | "no-approved-source" | "no-grounding";
  searchEntryPointHtml: string | null;
  retrievedOn: string;
}

const host = (uri: string) => {
  try {
    return new URL(uri).hostname.toLowerCase();
  } catch {
    return "";
  }
};

/** Resolves the publisher behind a chunk: the domain field, else a domain-shaped title, else the URI host unless it is a redirect. */
export function resolvePublisher(c: GroundingChunkLike): string | null {
  const w = c.web;
  if (!w) return null;
  const cands = [w.domain, w.title, host(w.uri ?? "")].filter(Boolean) as string[];
  for (const raw of cands) {
    const s = raw.toLowerCase().trim().replace(/^www\./, "");
    if (/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s) && !/vertexaisearch|googleusercontent|google\.com$/.test(s)) return s;
  }
  return null;
}

export const isApproved = (publisher: string | null) =>
  !!publisher && APPROVED_PUBLISHERS.some((a) => publisher === a || publisher.endsWith(`.${a}`));

export function gate(answer: string, meta: GroundingMetadataLike | undefined, retrievedOn: string): GateResult {
  const chunks = meta?.groundingChunks ?? [];
  const sources: Source[] = chunks.map((c) => {
    const publisher = resolvePublisher(c);
    return { publisher, title: c.web?.title ?? publisher ?? "Source", uri: c.web?.uri ?? "", approved: isApproved(publisher) };
  });
  const supports = meta?.groundingSupports ?? [];
  if (!chunks.length || !supports.length) {
    return {
      operative: [],
      general: answer.trim() ? [{ text: answer.trim(), sources: [], operative: false }] : [],
      sources,
      status: "no-grounding",
      searchEntryPointHtml: meta?.searchEntryPoint?.renderedContent ?? null,
      retrievedOn,
    };
  }
  const covered: GatedSegment[] = supports
    .filter((s) => s.segment?.text?.trim())
    .map((s) => {
      const segSources = (s.groundingChunkIndices ?? []).map((i) => sources[i]).filter(Boolean);
      return { text: s.segment!.text!.trim(), sources: segSources, operative: segSources.some((x) => x.approved) };
    });
  // Text of the answer that no support covers is general information at most.
  let rest = answer;
  for (const c of covered) rest = rest.replace(c.text, "\u0000");
  const uncovered = rest
    .split("\u0000")
    .map((t) => t.trim())
    .filter((t) => t.length > 20)
    .map((t) => ({ text: t, sources: [], operative: false }));
  const operative = covered.filter((c) => c.operative);
  return {
    operative,
    general: [...covered.filter((c) => !c.operative), ...uncovered],
    sources,
    status: operative.length ? "ok" : "no-approved-source",
    searchEntryPointHtml: meta?.searchEntryPoint?.renderedContent ?? null,
    retrievedOn,
  };
}
