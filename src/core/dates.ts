const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export interface CalendarDate { y: number; m: number; d: number }

/** Parses the date formats collector letters print. Returns null for anything it is not sure about. */
export function parsePrintedDate(text: string): CalendarDate | null {
  const t = text.trim().replace(/(\d)(st|nd|rd|th)\b/gi, "$1");
  let m = t.match(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (m) return build(Number(m[3]), monthIndex(m[1]!), Number(m[2]));
  m = t.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(\d{4})\b/);
  if (m) return build(Number(m[3]), monthIndex(m[2]!), Number(m[1]));
  m = t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/); // US order, month first
  if (m) return build(Number(m[3]), Number(m[1]), Number(m[2]));
  m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return build(Number(m[1]), Number(m[2]), Number(m[3]));
  return null;
}

function monthIndex(name: string): number {
  const n = name.toLowerCase();
  const i = MONTHS.findIndex((mm) => mm === n || mm.slice(0, 3) === n.slice(0, 3) && n.length <= 4);
  return i + 1;
}

function build(y: number, m: number, d: number): CalendarDate | null {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? { y, m, d } : null;
}

export function daysBetween(from: CalendarDate, to: CalendarDate): number {
  return Math.round((Date.UTC(to.y, to.m - 1, to.d) - Date.UTC(from.y, from.m - 1, from.d)) / 86_400_000);
}

export type DeadlineState =
  | { state: "confirmed"; date: CalendarDate; daysRemaining: number; windowOpen: boolean }
  | { state: "needs_review"; reason: string };

/** A deadline is confirmed only when it parses and is plausible next to today's date. */
export function assessDeadline(printed: string | null, today: CalendarDate): DeadlineState {
  if (!printed) return { state: "needs_review", reason: "No printed end date was found in the letter." };
  const date = parsePrintedDate(printed);
  if (!date) return { state: "needs_review", reason: "The date text could not be read as a calendar date." };
  const days = daysBetween(today, date);
  if (days > 60) return { state: "needs_review", reason: "The date is more than 60 days away, which is unusual for a 30-day dispute period." };
  if (days < -365) return { state: "needs_review", reason: "The date is more than a year in the past." };
  return { state: "confirmed", date, daysRemaining: Math.max(0, days), windowOpen: days >= 0 };
}

export const formatDate = (d: CalendarDate) => `${d.d} ${MONTHS[d.m - 1]![0]!.toUpperCase()}${MONTHS[d.m - 1]!.slice(1)} ${d.y}`;
