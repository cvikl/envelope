// Calendar reminder (.ics), made on the device. Contains no name, amount or account.

export function reminderIcs(endDateIso: string, nowUtc: Date = new Date()): string {
  const [y, m, d] = endDateIso.split("-").map(Number);
  const remind = new Date(Date.UTC(y, m - 1, d - 7));
  const day = (dt: Date) => `${dt.getUTCFullYear()}${String(dt.getUTCMonth() + 1).padStart(2, "0")}${String(dt.getUTCDate()).padStart(2, "0")}`;
  const stamp = nowUtc.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const start = remind.getTime() > nowUtc.getTime() ? remind : nowUtc;
  const next = new Date(start.getTime() + 86_400_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Envelope//EN",
    "BEGIN:VEVENT",
    `UID:envelope-${endDateIso}-${stamp}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${day(start)}`,
    `DTEND;VALUE=DATE:${day(next)}`,
    `SUMMARY:Send the dispute letter (end date printed: ${endDateIso})`,
    "DESCRIPTION:The letter prints a dispute end date. Send your letter before it\\, by certified mail if you can\\, and keep a copy.",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
