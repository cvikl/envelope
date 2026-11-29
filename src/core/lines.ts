// Numbered lines with positions: the authority for where each fact sits on the page.

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Line {
  /** 1-based line number, as shown to the on-device model ("L07: ...") and to the user. */
  n: number;
  text: string;
  box: Box | null;
  /** Text-recognition confidence 0..100, or null for built-in text. */
  conf: number | null;
}

export function numberLines(texts: { text: string; box?: Box | null; conf?: number | null }[]): Line[] {
  return texts
    .map((t) => ({ ...t, text: t.text.replace(/\s+/g, " ").trim() }))
    .filter((t) => t.text.length > 0)
    .map((t, i) => ({ n: i + 1, text: t.text, box: t.box ?? null, conf: t.conf ?? null }));
}

export const formatLine = (l: Line) => `L${String(l.n).padStart(2, "0")}: ${l.text}`;

/** Rough token estimate for the on-device budget (4 characters per token, rounded up, plus line labels). */
export const estimateTokens = (s: string) => Math.ceil(s.length / 4);

/** Splits lines into chunks so each on-device call stays under the token budget. */
export function chunkLines(lines: Line[], maxTokens: number): Line[][] {
  const chunks: Line[][] = [];
  let cur: Line[] = [];
  let tokens = 0;
  for (const l of lines) {
    const t = estimateTokens(formatLine(l)) + 1;
    if (cur.length && tokens + t > maxTokens) {
      chunks.push(cur);
      cur = [];
      tokens = 0;
    }
    cur.push(l);
    tokens += t;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}
