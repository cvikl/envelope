// Re-scores saved readings (out/results/*.json) with the current plain-code checks, so a change
// to a check is measured on exactly the same model answers. Loaded by scripts/score.mjs.
import { SAMPLES, type Expected } from "../src/core/samples";
import { reviewRecord } from "../src/core/record";
import { score, type Outcome } from "../src/Compare";
import { checkDisputeLine } from "../src/lib/disputeLine";
import { normaliseRecord } from "../src/lib/normalise";
import { buildLetters } from "../src/samples/letters";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function cases(set: "samples" | "extended", today: string): { id: string; lines: string[]; expected: Expected }[] {
  if (set === "samples") return SAMPLES.map((s) => ({ id: s.id, lines: s.lines, expected: s.expected }));
  return buildLetters(today).map((l) => {
    const lines: string[] = [];
    for (const r of l.rows) for (const t of [r.heading, r.para, r.left, r.right]) if (t) lines.push(t);
    const t = l.truth;
    let expected: Expected;
    if (t.expectStop) expected = { kind: "COURT" };
    else if (t.endDate) {
      const [y, m, d] = t.endDate.split("-").map(Number);
      expected = { kind: "PRINTED_DATE", date_text: `${MONTHS[m - 1]} ${d}, ${y}` };
    } else if (t.deadlineStyle === "prose") expected = { kind: "RULE_ONLY" };
    else expected = { kind: "NOT_FOUND" };
    return { id: l.id, lines, expected };
  });
}

export function rescore(file: { r: { summary: { set: "samples" | "extended"; today: string; reader: string }; rows: { id: string; outcome: Outcome; raw: unknown; ms: number; source: string }[] } }, withCheck: boolean) {
  const { set, today: t } = file.r.summary;
  const [y, m, d] = t.split("-").map(Number);
  const today = { y, m, d };
  const byId = new Map(cases(set, t).map((c) => [c.id, c]));
  const out = file.r.rows.map((row) => {
    const c = byId.get(row.id)!;
    if (c.expected.kind === "COURT" || row.raw === null) return { id: row.id, outcome: row.outcome, ms: row.ms };
    const raw = withCheck ? normaliseRecord(row.raw, c.lines) : row.raw;
    const rev0 = reviewRecord(raw, c.lines, today);
    const rev = withCheck ? checkDisputeLine(rev0, c.lines) : rev0;
    return { id: row.id, outcome: score(c.expected, rev, false, raw), ms: row.ms };
  });
  const all = cases(set, t);
  const n = (o: Outcome) => out.filter((r) => r.outcome === o).length;
  const ms = out.filter((r) => r.ms).map((r) => r.ms).sort((a, b) => a - b);
  return {
    reader: file.r.summary.reader, set, letters: all.length, check: withCheck,
    printed: all.filter((c) => c.expected.kind === "PRINTED_DATE").length, right: n("right"), wrongConfirmed: n("wrong"),
    ruleOnly: all.filter((c) => c.expected.kind === "RULE_ONLY").length, ruleFound: n("rule-found"),
    court: all.filter((c) => c.expected.kind === "COURT").length, stopped: n("stopped"),
    medianMs: ms[Math.floor(ms.length / 2)] ?? 0, wrongIds: out.filter((r) => r.outcome === "wrong").map((r) => r.id), missedIds: out.filter((r) => r.outcome === "review" && byId.get(r.id)!.expected.kind === "PRINTED_DATE").map((r) => r.id),
  };
}
