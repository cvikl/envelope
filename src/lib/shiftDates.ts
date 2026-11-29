// The fictional sample letters were written with dates around 29 Nov 2026. Shown on any other day,
// their printed deadlines would drift into the past or future. For the app (not for the tests or
// the measurement, which fix the date), every date in a sample is moved by the same number of days
// as today is from 29 Nov 2026, in the format it was printed in; a weekday before a date is updated.

import { findDates, daysBetween, deviceDate } from "./findDates";

export const SAMPLE_REFERENCE_DAY = "2026-11-29";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function shiftIso(iso: string, days: number): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days));
}

export function shiftText(text: string, days: number): string {
  if (!days) return text;
  let out = "";
  let at = 0;
  for (const f of findDates(text)) {
    const dt = shiftIso(f.iso, days);
    const y = dt.getUTCFullYear(), m = dt.getUTCMonth() + 1, d = dt.getUTCDate();
    const formatted = f.text.includes("/") ? `${String(m).padStart(2, "0")}/${String(d).padStart(2, "0")}/${y}` : `${MONTHS[m - 1]} ${d}, ${y}`;
    let before = text.slice(at, f.index);
    before = before.replace(new RegExp(`\\b(${WEEKDAYS.join("|")}),\\s*$`), `${WEEKDAYS[dt.getUTCDay()]}, `);
    out += before + formatted;
    at = f.index + f.text.length;
  }
  return out + text.slice(at);
}

/** Days from the samples' reference day to the device's date. */
export const sampleOffset = (today: string = deviceDate()) => daysBetween(SAMPLE_REFERENCE_DAY, today);

export const shiftLines = (lines: string[], days: number) => lines.map((l) => shiftText(l, days));
