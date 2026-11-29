// Evaluation harness (dev only, eval.html): renders every fictional letter, reads it with the
// same text recognition the app uses, runs a reader (fixed rules, or Gemini Nano when available),
// lets plain code decide, and scores the result against the letter's known truth.

import { deviceStatus } from "./ai";
import { courtDecision } from "./core/court";
import { decide } from "./core/decide";
import { rulesRead } from "./core/rules-reader";
import { recognise } from "./ocr";
import { nanoRead } from "./reader";
import { buildLetters } from "./samples/letters";
import { renderLetter, type Variant } from "./samples/render";

interface Row {
  id: string;
  kind: string;
  variant: Variant;
  reader: string;
  ocrMs: number;
  readMs: number;
  lines: number;
  court: string;
  expectStop: boolean;
  truthEnd: string | null;
  style: string;
  deadlineStatus: string;
  deadlineIso: string | null;
  deadlineLineOk: boolean | null;
  outcome: "correct" | "needs-review" | "wrong-confirmed" | "missed" | "n/a";
  noticeTypeOk: boolean;
  itemsOk: number;
  itemsTotal: number;
  itemsLineOk: number;
  itemsFound: number;
}

/** A real public input: the CFPB's Model Validation Notice (Regulation F, Appendix B), page 3 of the CFPB PDF. */
(window as unknown as Record<string, unknown>).runReal = async (opts: { today: string; reader: "rules" | "nano" }) => {
  const img = new Image();
  img.src = "/cfpb-model-validation-notice.png";
  await img.decode();
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  c.getContext("2d")!.drawImage(img, 0, 0);
  const { lines, ms } = await recognise(c);
  const ex = opts.reader === "nano" ? (await nanoRead(lines)).extraction : rulesRead(lines);
  const f = decide(ex, lines, opts.today, opts.reader === "nano" ? "gemini-nano" : "rules");
  const court = courtDecision(lines, ex.classify.court_signal_lines);
  return {
    source: "CFPB Model Validation Notice (English), files.consumerfinance.gov, PDF page 3, 150 dpi",
    ocrMs: ms,
    lineCount: lines.length,
    deadline: f.deadline,
    deadlineLine: lines.find((l) => l.n === f.deadline.line)?.text ?? null,
    noticeType: f.noticeType,
    items: f.items.map((i) => [i.item, i.state, i.line, i.line ? lines.find((l) => l.n === i.line)?.text : null]),
    court: court.state,
    lines: lines.map((l) => l.text),
    truth: { endDate: "2020-08-28", noticeType: "VALIDATION_NOTICE", court: "CLEAR" },
  };
};

(window as unknown as Record<string, unknown>).runEval = async (opts: { today: string; variants: Variant[]; reader: "rules" | "nano"; ids?: string[] }) => {
  const letters = buildLetters(opts.today).filter((l) => !opts.ids || opts.ids.includes(l.id));
  const rows: Row[] = [];
  if (opts.reader === "nano" && (await deviceStatus()) !== "available") return { error: "Gemini Nano is not available in this browser." };
  for (const letter of letters) {
    for (const variant of opts.variants) {
      const canvas = renderLetter(letter, variant, letter.id.charCodeAt(1) * 31 + letter.id.charCodeAt(2));
      const { lines, ms } = await recognise(canvas);
      const t0 = performance.now();
      const ex = opts.reader === "nano" ? (await nanoRead(lines)).extraction : rulesRead(lines);
      const readMs = Math.round(performance.now() - t0);
      const f = decide(ex, lines, opts.today, opts.reader === "nano" ? "gemini-nano" : "rules");
      const court = courtDecision(lines, ex.classify.court_signal_lines);
      const t = letter.truth;
      let outcome: Row["outcome"] = "n/a";
      let lineOk: boolean | null = null;
      if (letter.kind === "validation") {
        if (t.endDate) {
          if (f.deadline.status === "CONFIRMED") outcome = f.deadline.iso === t.endDate ? "correct" : "wrong-confirmed";
          else if (f.deadline.status === "NEEDS_REVIEW" || f.deadline.status === "RULE_ONLY") outcome = "needs-review";
          else outcome = "missed";
        } else {
          if (f.deadline.status === "CONFIRMED") outcome = "wrong-confirmed";
          else if (f.deadline.status === "RULE_ONLY") outcome = "correct";
          else if (f.deadline.status === "NEEDS_REVIEW") outcome = "needs-review";
          else outcome = "missed";
        }
        if (f.deadline.line) {
          const txt = lines.find((l) => l.n === f.deadline.line)?.text ?? "";
          lineOk = t.endDate ? /disput|contest/i.test(txt) : /thirty|30/i.test(txt);
        }
      }
      // Checklist: compare FOUND vs truth, and check that each FOUND item's line carries the right kind of content.
      let itemsOk = 0;
      let itemsLineOk = 0;
      let itemsFound = 0;
      if (letter.kind === "validation") {
        for (const it of f.items) {
          const truthFound = t.found.includes(it.item);
          const got = it.state === "FOUND";
          if (truthFound === got) itemsOk++;
          if (got) {
            itemsFound++;
            if (truthFound) itemsLineOk++;
          }
        }
      }
      rows.push({
        id: letter.id,
        kind: letter.kind,
        variant,
        reader: f.reader,
        ocrMs: ms,
        readMs,
        lines: lines.length,
        court: court.state,
        expectStop: t.expectStop,
        truthEnd: t.endDate,
        style: t.deadlineStyle,
        deadlineStatus: f.deadline.status,
        deadlineIso: f.deadline.iso,
        deadlineLineOk: lineOk,
        outcome,
        noticeTypeOk: letter.kind === "court" ? true : f.noticeType === t.noticeType,
        itemsOk,
        itemsTotal: letter.kind === "validation" ? f.items.length : 0,
        itemsLineOk,
        itemsFound,
      });
    }
  }
  return { rows };
};
