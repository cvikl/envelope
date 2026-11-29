// Runs the evaluation harness in a separate headless Chrome against the dev server and writes
// out/eval-<reader>.json plus a printed summary. Usage:
//   npm run dev   (in another terminal)   then   npm run eval [-- --reader nano] [-- --url http://localhost:5173]
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const serve = arg("serve", null);
let server = null;
let url = arg("url", "http://localhost:5173");
if (serve) {
  const { preview } = await import("vite");
  server = await preview({ build: { outDir: serve }, preview: { port: 4179, strictPort: false, open: false } });
  url = server.resolvedUrls.local[0].replace(/\/$/, "");
}
const reader = arg("reader", "rules");
const today = arg("today", "2026-11-29");
const variants = arg("variants", "clean,skewed,dim").split(",").filter((v) => v && v !== "none");
const chrome = process.env.CHROME_PATH || "/usr/bin/google-chrome";

const browser = await puppeteer.launch({ executablePath: chrome, headless: true, protocolTimeout: 0, args: ["--no-first-run", "--no-default-browser-check"] });
const page = await browser.newPage();
await page.goto(`${url}/eval.html`, { waitUntil: "networkidle0" });
await page.waitForFunction(() => typeof window.runEval === "function");
const t0 = Date.now();
const real = await page.evaluate((o) => window.runReal(o), { today, reader });
const res = await page.evaluate((o) => window.runEval(o), { today, variants, reader });
await browser.close();
if (server) await server.close();
if (res.error) {
  console.log(`BLOCKED: ${res.error}`);
  process.exit(2);
}
const rows = res.rows;
mkdirSync("out", { recursive: true });
writeFileSync(variants.length ? `out/eval-${reader}.json` : `out/real-${reader}.json`, JSON.stringify({ at: new Date().toISOString(), today, variants, reader, real, rows }, null, 1));
console.log(`REAL INPUT (${real.source}): ${real.lineCount} lines; deadline ${real.deadline.status} ${real.deadline.iso ?? ""} flag=${real.deadline.flag} (truth ${real.truth.endDate}); line: ${real.deadlineLine}; type ${real.noticeType}; court ${real.court}; checklist found ${real.items.filter((i) => i[1] === "FOUND").length}/9`);

const by = (f) => rows.filter(f);
const pct = (a, b) => (b ? `${a}/${b} (${Math.round((100 * a) / b)} %)` : "0/0");
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};
console.log(`reader=${reader} today=${today} variants=${variants.join("/")} letters×variants=${rows.length} wall=${Math.round((Date.now() - t0) / 1000)} s`);
for (const v of variants) {
  const V = by((r) => r.kind === "validation" && r.variant === v);
  const printed = V.filter((r) => r.truthEnd);
  const prose = V.filter((r) => !r.truthEnd);
  const C = by((r) => r.kind === "court" && r.variant === v);
  const X = by((r) => r.kind === "confusing" && r.variant === v);
  const ok = V.filter((r) => r.outcome === "correct").length;
  const rev = V.filter((r) => r.outcome === "needs-review").length;
  const wrong = V.filter((r) => r.outcome === "wrong-confirmed").length;
  console.log(`\n[${v}] deadline: correct ${pct(ok, V.length)}, needs review ${rev}, wrong-confirmed ${wrong}, missed ${V.filter((r) => r.outcome === "missed").length}`);
  console.log(`  printed-date letters correct ${pct(printed.filter((r) => r.outcome === "correct").length, printed.length)}; prose-only recognised as rule ${pct(prose.filter((r) => r.outcome === "correct").length, prose.length)}`);
  console.log(`  correct-or-review ${pct(ok + rev, V.length)} (target ≥27/30 and 0 wrong-confirmed)`);
  console.log(`  notice type ${pct(V.concat(X).filter((r) => r.noticeTypeOk).length, V.length + X.length)}; checklist states ${pct(V.reduce((a, r) => a + r.itemsOk, 0), V.reduce((a, r) => a + r.itemsTotal, 0))}; FOUND facts that are truly present ${pct(V.reduce((a, r) => a + r.itemsLineOk, 0), V.reduce((a, r) => a + r.itemsFound, 0))}`);
  console.log(`  court stop ${pct(C.filter((r) => r.court === "STOP").length, C.length)} (review ${C.filter((r) => r.court === "REVIEW").length}); confusing letters wrongly stopped ${X.filter((r) => r.court === "STOP").length}/${X.length}, sent to review ${X.filter((r) => r.court === "REVIEW").length}`);
  console.log(`  median OCR ${median(V.map((r) => r.ocrMs))} ms, median read ${median(V.map((r) => r.readMs))} ms`);
}
