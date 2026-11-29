/** Deterministic signals that a page may be a court document. Envelope stops when it sees them. */
const STRONG: [RegExp, string][] = [
  [/\bsummons\b/i, "the word summons"],
  [/\b(plaintiff|defendant)s?\b/i, "plaintiff or defendant"],
  [/\b(case|docket|index|civil action)\s*(no\.?|number|#)/i, "a case or docket number"],
  [/\bin the .{0,40}\bcourt\b/i, "a court caption"],
  [/\byou (have been|are being) sued\b/i, "a statement that you are being sued"],
];
const WEAK: [RegExp, string][] = [
  [/\b(superior|district|county|circuit|municipal|small claims|justice) court\b/i, "a court name"],
  [/\b(hearing|appear in court|file an answer|answer (the|this) complaint|default judgment)\b/i, "hearing or answer language"],
  [/\bcomplaint\b.{0,40}\bfiled\b|\bfiled\b.{0,40}\bcomplaint\b/i, "a filed complaint"],
  [/\b(served|service of process)\b/i, "service language"],
];

export interface CourtCheck { stop: boolean; signals: string[] }

export function courtSignals(lines: string[]): CourtCheck {
  const text = lines.join("\n");
  const strong = STRONG.filter(([re]) => re.test(text)).map(([, n]) => n);
  const weak = WEAK.filter(([re]) => re.test(text)).map(([, n]) => n);
  return { stop: strong.length >= 1 && strong.length + weak.length >= 2 || weak.length >= 3, signals: [...strong, ...weak] };
}

export const COURT_STOP_MESSAGE =
  "Envelope detected signals that this may be a court document. It will not prepare a debt collection reply. Review every date shown and seek qualified help promptly.";
