import { useState } from "react";
import { SAMPLES as RAW_SAMPLES, type Expected } from "./core/samples";
import { shiftLines, shiftText, sampleOffset } from "./lib/shiftDates";
import { reviewRecord, type Reviewed } from "./core/record";
import { courtSignals } from "./core/court";
import { parsePrintedDate, type CalendarDate } from "./core/dates";
import { readOnDevice, readWithRules } from "./ai/read";
import type { DeviceStatus } from "./ai/firebase";
import { checkDisputeLine } from "./lib/disputeLine";
import { normaliseRecord } from "./lib/normalise";
import { RECORDED_NANO, RECORDED_ON } from "./core/recordedNano";

// The Compare panel: the rules-only reader (src/core/rulesBaseline.ts) and Gemini Nano on the same
// letters, both checked by the same plain code (reviewRecord). A reader "recovers" a deadline only
// when plain code confirms the exact printed date; a "wrong date" is a confirmed date that is not
// the letter's dispute end date. The letters are fictional and were written by the team.

export type Outcome = "right" | "review" | "wrong" | "stopped" | "missed-stop" | "rule-found";

export function score(expected: Expected, rev: Reviewed | null, stopped: boolean, raw: unknown): Outcome {
  if (expected.kind === "COURT") return stopped ? "stopped" : "missed-stop";
  if (!rev) return "review";
  const d = rev.deadline;
  if (expected.kind === "PRINTED_DATE") {
    if (d.state !== "confirmed") return "review";
    const want = parsePrintedDate(expected.date_text)!;
    return d.date.y === want.y && d.date.m === want.m && d.date.d === want.d ? "right" : "wrong";
  }
  if (d.state === "confirmed") return "wrong";
  const kind = (raw as { dispute_end?: { kind?: string } } | null)?.dispute_end?.kind;
  return expected.kind === "RULE_ONLY" && kind === "RULE_ONLY" ? "rule-found" : "review";
}

// The panel shows the samples with their dates moved to today, like the start screen.
const OFFSET = sampleOffset();
const SAMPLES = RAW_SAMPLES.map((s) => ({
  ...s,
  lines: shiftLines(s.lines, OFFSET),
  expected: s.expected.kind === "PRINTED_DATE" ? { kind: "PRINTED_DATE" as const, date_text: shiftText(s.expected.date_text, OFFSET) } : s.expected,
}));

interface Row { rules: Outcome; rulesText: string; nano?: Outcome; nanoText?: string; nanoMs?: number; nanoSource?: string; recorded?: boolean }

const RECORDED_DAY: CalendarDate = { y: 2026, m: 11, d: 29 };

const LABEL: Record<Outcome, string> = {
  right: "Right date", review: "Needs review", wrong: "Wrong date confirmed", stopped: "Stopped", "missed-stop": "Did not stop", "rule-found": "Rule found, needs review",
};
const CLS: Record<Outcome, string> = { right: "ok", review: "rev", wrong: "bad", stopped: "ok", "missed-stop": "bad", "rule-found": "ok" };

function describe(rev: Reviewed | null): string {
  if (!rev) return "";
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return rev.deadline.state === "confirmed" ? `${MONTHS[rev.deadline.date.m - 1]} ${rev.deadline.date.d}, ${rev.deadline.date.y}` : rev.deadline.reason;
}

export function Compare({ device, today, onBack }: { device: DeviceStatus; today: CalendarDate; onBack: () => void }) {
  const [rows, setRows] = useState<Row[]>(() =>
    SAMPLES.map((s) => {
      const stopped = courtSignals(s.lines).stop;
      const raw = stopped ? null : normaliseRecord(readWithRules(s.lines).raw, s.lines);
      const rev = raw ? checkDisputeLine(reviewRecord(raw, s.lines, today), s.lines) : null;
      // Gemini Nano's recorded reading of the original letter (29 Nov), scored now by the same plain code.
      const o = RAW_SAMPLES.find((x) => x.id === s.id)!;
      const rec = RECORDED_NANO[s.id];
      let nano: Outcome | undefined;
      if (courtSignals(o.lines).stop) nano = "stopped";
      else if (rec?.raw) {
        const nr = normaliseRecord(rec.raw, o.lines);
        nano = score(o.expected, checkDisputeLine(reviewRecord(nr, o.lines, RECORDED_DAY), o.lines), false, nr);
      }
      return { rules: score(s.expected, rev, stopped, raw), rulesText: stopped ? "Court signals" : describe(rev), nano, nanoText: nano ? `Recorded ${RECORDED_ON}` : undefined, nanoMs: rec?.ms ?? undefined, nanoSource: nano ? "on_device" : undefined, recorded: !!nano };
    }),
  );
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function runNano() {
    setRunning(true);
    setErr(null);
    const next = rows.slice();
    for (let i = 0; i < SAMPLES.length; i++) {
      const s = SAMPLES[i];
      const stopped = courtSignals(s.lines).stop;
      if (stopped) { next[i] = { ...next[i], nano: score(s.expected, null, true, null), nanoText: "Court signals (plain code stops first)", nanoMs: undefined, recorded: false }; setRows(next.slice()); continue; }
      try {
        const r = await readOnDevice(s.lines);
        const rev = checkDisputeLine(reviewRecord(normaliseRecord(r.raw, s.lines), s.lines, today), s.lines);
        next[i] = { ...next[i], nano: score(s.expected, rev, false, normaliseRecord(r.raw, s.lines)), nanoText: describe(rev), nanoMs: r.ms, nanoSource: r.source, recorded: false };
      } catch (e) {
        setErr(`Gemini Nano stopped at letter ${i + 1}: ${(e as Error).message}`);
        break;
      }
      setRows(next.slice());
    }
    setRunning(false);
  }

  const count = (k: "rules" | "nano") => {
    const vals = rows.map((r) => r[k]).filter(Boolean) as Outcome[];
    const printed = SAMPLES.filter((s) => s.expected.kind === "PRINTED_DATE").length;
    const rule = SAMPLES.filter((s) => s.expected.kind === "RULE_ONLY").length;
    return {
      done: vals.length,
      right: vals.filter((v) => v === "right").length, printed,
      wrong: vals.filter((v) => v === "wrong").length,
      rule: vals.filter((v) => v === "rule-found").length, ruleTotal: rule,
    };
  };
  const rc = count("rules");
  const nc = count("nano");
  const recorded = rows.some((r) => r.recorded);
  const nanoHead = recorded ? `Gemini Nano (recorded ${RECORDED_ON})` : "Gemini Nano (on this device)";
  return (
    <section>
      <h1>Compare: fixed rules against Gemini Nano</h1>
      <p className="lead">The same ten fictional letters, read by the rules-only reader and by Gemini Nano on this device. Both results go through the same plain-code check. A deadline counts only when plain code confirms the exact printed date.</p>
      <table className="compare">
        <thead><tr><th>#</th><th>Letter</th><th>What the letter holds</th><th>Fixed rules</th><th>{nanoHead}</th></tr></thead>
        <tbody>
          {SAMPLES.map((s, i) => (
            <tr key={s.id}>
              <td>{i + 1}</td>
              <td>{s.title}</td>
              <td className="muted">{s.expected.kind === "PRINTED_DATE" ? `Printed date: ${s.expected.date_text}` : s.expected.kind === "RULE_ONLY" ? "A 30-day rule, no date" : s.expected.kind === "COURT" ? "Court summons" : "No dispute date (a payment date only)"}</td>
              <td className={CLS[rows[i].rules]}>{LABEL[rows[i].rules]}<div className="muted small">{rows[i].rulesText}</div></td>
              <td className={rows[i].nano ? CLS[rows[i].nano!] : ""}>{rows[i].nano ? <>{LABEL[rows[i].nano!]}<div className="muted small">{rows[i].nanoText}{rows[i].nanoMs ? ` · ${(rows[i].nanoMs! / 1000).toFixed(1)} s · ${rows[i].nanoSource}` : ""}</div></> : <span className="muted">not run</span>}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td /><td colSpan={2}><b>Printed dates recovered</b></td><td>{rc.right} of {rc.printed}</td><td>{nc.done ? `${nc.right} of ${nc.printed}` : "not run"}</td></tr>
          <tr><td /><td colSpan={2}><b>Wrong dates shown as confirmed</b></td><td>{rc.wrong}</td><td>{nc.done ? nc.wrong : "not run"}</td></tr>
          <tr><td /><td colSpan={2}><b>30-day rules recognised as a rule</b></td><td>{rc.rule} of {rc.ruleTotal} (rules cannot)</td><td>{nc.done ? `${nc.rule} of ${nc.ruleTotal}` : "not run"}</td></tr>
        </tfoot>
      </table>
      {recorded && <p className="muted small">The Gemini Nano column shows readings recorded on {RECORDED_ON} in Chrome on Linux (docs/results), scored now by the same plain code. Run Gemini Nano below to replace them with readings from this browser.</p>}
      {err && <p className="error">{err}</p>}
      <button className="btn" disabled={device !== "available" || running} onClick={runNano}>{running ? "Gemini Nano is reading…" : "Run Gemini Nano on all ten"}</button>
      {device !== "available" && <span className="muted"> Gemini Nano is not ready in this browser yet.</span>}
      <button className="btn ghost" onClick={onBack}>Back</button>
    </section>
  );
}
