// Evaluation harness (eval.html, built only for measurement, never into the app). It runs the
// rules-only reader and Gemini Nano through the same plain-code check (reviewRecord) and the
// same scoring as the Compare panel, on the ten samples and on the extended set of 60 fictional
// letters (src/samples/letters.ts). Text only: the lines are given as text recognition would.

import { SAMPLES, type Expected } from "./core/samples";
import { reviewRecord } from "./core/record";
import { courtSignals } from "./core/court";
import { readOnDevice, readWithRules } from "./ai/read";
import { score, type Outcome } from "./Compare";
import { courtDecision } from "./lib/courtLines";
import { numberLines } from "./lib/lines";
import { buildLetters } from "./samples/letters";
import type { CalendarDate } from "./core/dates";
import { checkDisputeLine } from "./lib/disputeLine";
import { normaliseRecord } from "./lib/normalise";

interface Case { id: string; lines: string[]; expected: Expected }

function extended(today: string): Case[] {
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return buildLetters(today).map((l) => {
    const lines: string[] = [];
    for (const r of l.rows) for (const t of [r.heading, r.para, r.left, r.right]) if (t) lines.push(t);
    const t = l.truth;
    let expected: Expected;
    if (t.expectStop) expected = { kind: "COURT" };
    else if (t.endDate) {
      const [y, m, d] = t.endDate.split("-").map(Number);
      expected = { kind: "PRINTED_DATE", date_text: `${months[m - 1]} ${d}, ${y}` };
    } else if (t.deadlineStyle === "prose") expected = { kind: "RULE_ONLY" };
    else expected = { kind: "NOT_FOUND" };
    return { id: l.id, lines, expected };
  });
}

export async function runCompare(opts: { reader: "nano" | "rules"; set: "samples" | "extended"; today: string; disputeLine?: boolean }) {
  const [y, m, d] = opts.today.split("-").map(Number);
  const today: CalendarDate = { y, m, d };
  const cases: Case[] = opts.set === "samples" ? SAMPLES.map((s) => ({ id: s.id, lines: s.lines, expected: s.expected })) : extended(opts.today);
  const rows: { id: string; expected: Expected; outcome: Outcome; got: string; ms: number; source: string; raw: unknown }[] = [];
  for (const c of cases) {
    const stopped = courtSignals(c.lines).stop || courtDecision(numberLines(c.lines.map((text) => ({ text })))).state === "STOP";
    if (stopped || c.expected.kind === "COURT") {
      rows.push({ id: c.id, expected: c.expected, outcome: score(c.expected, null, stopped, null), got: stopped ? "stopped" : "not stopped", ms: 0, source: "plain code", raw: null });
      if (stopped) continue;
    }
    try {
      const r = opts.reader === "nano" ? await readOnDevice(c.lines) : readWithRules(c.lines);
      const rev0 = reviewRecord(opts.disputeLine === false ? r.raw : normaliseRecord(r.raw, c.lines), c.lines, today);
      const rev = opts.disputeLine === false ? rev0 : checkDisputeLine(rev0, c.lines);
      const got = rev.deadline.state === "confirmed" ? `${rev.deadline.date.y}-${rev.deadline.date.m}-${rev.deadline.date.d}` : `review: ${rev.deadline.reason}`;
      if (c.expected.kind !== "COURT") rows.push({ id: c.id, expected: c.expected, outcome: score(c.expected, rev, false, opts.disputeLine === false ? r.raw : normaliseRecord(r.raw, c.lines)), got, ms: r.ms, source: r.source, raw: r.raw });
    } catch (e) {
      rows.push({ id: c.id, expected: c.expected, outcome: "review", got: `error: ${(e as Error).message}`, ms: 0, source: "error", raw: null });
    }
    (window as unknown as { __progress: number }).__progress = rows.length;
  }
  const n = (o: Outcome) => rows.filter((r) => r.outcome === o).length;
  const summary = {
    reader: opts.reader, set: opts.set, today: opts.today, letters: cases.length,
    printed: cases.filter((c) => c.expected.kind === "PRINTED_DATE").length, right: n("right"),
    wrongConfirmed: n("wrong"), ruleOnly: cases.filter((c) => c.expected.kind === "RULE_ONLY").length, ruleFound: n("rule-found"),
    court: cases.filter((c) => c.expected.kind === "COURT").length, stopped: n("stopped"), missedStop: n("missed-stop"),
    medianMs: [...rows.filter((r) => r.ms).map((r) => r.ms)].sort((a, b) => a - b)[Math.floor(rows.filter((r) => r.ms).length / 2)] ?? 0,
  };
  return { summary, rows };
}

(window as unknown as { runCompare: typeof runCompare }).runCompare = runCompare;
