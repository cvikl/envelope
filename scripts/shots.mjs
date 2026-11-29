// Walks the one path in a separate headless Chrome and saves a screenshot of every screen to
// out/shots/. Usage: npm run dev (another terminal), then node scripts/shots.mjs [--url ...] [--sample V01]
import puppeteer from "puppeteer-core";
import { mkdirSync } from "node:fs";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const url = arg("url", "http://localhost:5173");
const sample = arg("sample", "V01");
const dir = arg("out", "out/shots");
mkdirSync(dir, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true, defaultViewport: { width: 1440, height: 1000 } });
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("PAGE ERROR", e.message));
await page.goto(`${url}/?judge`, { waitUntil: "networkidle0" });
const shot = async (name) => {
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
  console.log("saved", name);
};
const click = async (sel) => {
  await page.waitForSelector(sel, { timeout: 120000 });
  await page.click(sel);
};
await shot("01-start");
await click(`[data-sample="${sample}"]`);
await page.waitForFunction(() => window.__envelope && !["start", "reading"].includes(window.__envelope.state.step), { timeout: 180000 });
await shot("02-after-read");
if (await page.$(".quote")) {
  await page.click(".quote");
  await shot("03-highlight");
}
if (await page.$('[data-act="compare"]')) {
  await page.click('[data-act="compare"]');
  await shot("04-compare");
}
if (await page.$('[data-go="goal"]')) {
  await page.click('[data-go="goal"]');
  await shot("05-goal");
  await click('[data-goal="NOT_MY_DEBT"]');
  await shot("06-what-leaves");
  await click('[data-act="keep-local"]');
  await shot("07-explain-local");
  await click('[data-chip="WHAT_HAPPENS_AFTER_I_DISPUTE"]');
  await shot("08-chip");
  await click('[data-go="reply"]');
  await page.type('[data-field="yourName"]', "Jordan A. Sample");
  await page.type('[data-field="debtDescription"]', "a hospital debt");
  await shot("09-reply");
  await click('[data-go="evidence"]');
  await shot("10-evidence");
}
const state = await page.evaluate(() => {
  const s = window.__envelope?.state;
  return s ? { step: s.step, lines: s.lines.length, deadline: s.findings?.deadline, court: s.court?.state, packet: s.packet, reader: s.findings?.reader } : null;
});
console.log(JSON.stringify(state, null, 1));
await browser.close();
