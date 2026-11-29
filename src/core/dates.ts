// Date parsing and day counting. Plain code; a deadline never depends on a model.

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MON_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";

export interface FoundDate {
  /** ISO calendar date YYYY-MM-DD (no time zone: a printed date is a calendar day). */
  iso: string;
  /** The exact text as it appears in the line. */
  text: string;
  index: number;
}

const valid = (y: number, m: number, d: number) => {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const monthNum = (s: string) => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().replace(".", "").slice(0, 3))) + 1;

/** Every calendar date written in a line, in US formats. Unparseable or impossible dates are not returned. */
export function findDates(line: string): FoundDate[] {
  const out: FoundDate[] = [];
  const push = (y: number, m: number, d: number, text: string, index: number) => {
    if (valid(y, m, d) && !out.some((o) => o.index === index)) out.push({ iso: iso(y, m, d), text, index });
  };
  // "August 28, 2020", "Aug. 28 2020"
  for (const m of line.matchAll(new RegExp(`\\b${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) {
    push(+m[3], monthNum(m[1]), +m[2], m[0], m.index!);
  }
  // "28 August 2020"
  for (const m of line.matchAll(new RegExp(`\\b(\\d{1,2})\\s+${MON_RE}\\s+(\\d{4})\\b`, "gi"))) {
    push(+m[3], monthNum(m[2]), +m[1], m[0], m.index!);
  }
  // "08/28/2020", "8-28-2020"
  for (const m of line.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g)) push(+m[3], +m[1], +m[2], m[0], m.index!);
  // "2020-08-28"
  for (const m of line.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) push(+m[1], +m[2], +m[3], m[0], m.index!);
  return out.sort((a, b) => a.index - b.index);
}

/** The device's calendar date in its own time zone, as YYYY-MM-DD. */
export function deviceDate(now: Date = new Date()): string {
  return iso(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** Whole days from a to b (both YYYY-MM-DD). */
export function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split("-").map(Number);
  const [yb, mb, db] = b.split("-").map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86_400_000);
}

export function humanDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${MONTHS[m - 1][0].toUpperCase()}${MONTHS[m - 1].slice(1)} ${d}, ${y}`;
}
