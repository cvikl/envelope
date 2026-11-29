import { parsePrintedDate } from "./dates";

/**
 * The rules-only reader. It exists to answer one question honestly. Could plain code do this
 * without a model? Run it and the on-device model on the same letters and publish both counts.
 */
export function rulesOnlyDeadline(lines: string[]): { found: true; line: number; date_text: string } | { found: false } {
  const DATE = /([A-Za-z]{3,9}\.?\s+\d{1,2}(st|nd|rd|th)?,?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?,?\s+\d{4})/;
  for (let i = 0; i < lines.length; i++) {
    const window = [lines[i - 1] ?? "", lines[i]!, lines[i + 1] ?? ""].join(" ");
    if (!/dispute/i.test(window)) continue;
    const m = lines[i]!.match(DATE);
    if (m && parsePrintedDate(m[0]) && /\b(by|before|until|no later than|on or before)\b/i.test(lines[i]!)) return { found: true, line: i + 1, date_text: m[0] };
  }
  return { found: false };
}
