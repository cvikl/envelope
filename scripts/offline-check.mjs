// Opens the app, switches the browser offline, reads a built-in sample, and writes
// out/offline.json. Usage: npm run dev (another terminal), then node scripts/offline-check.mjs
import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const url = process.argv[2] || "http://localhost:5173";
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", headless: true });
const page = await browser.newPage();
const failed = [];
page.on("requestfailed", (r) => failed.push(r.url()));
await page.goto(`${url}/`, { waitUntil: "networkidle0" });
await new Promise((r) => setTimeout(r, 3000)); // let the text-recognition engine finish loading
await page.setOfflineMode(true);
const results = [];
for (const id of ["V01", "V19", "C01"]) {
  await page.evaluate((i) => window.__envelope.open(i), id);
  await page.waitForFunction(() => !["start", "reading"].includes(window.__envelope.state.step), { timeout: 120000 });
  results.push(await page.evaluate((i) => ({ id: i, step: window.__envelope.state.step, lines: window.__envelope.state.lines.length, deadline: window.__envelope.state.findings?.deadline?.status ?? null, court: window.__envelope.state.court?.state ?? null }), id));
  await page.evaluate(() => {
    window.__envelope.state.step = "start";
  });
}
await browser.close();
const ok = results.every((r) => r.lines > 0) && failed.length === 0;
mkdirSync("out", { recursive: true });
writeFileSync("out/offline.json", JSON.stringify({ at: new Date().toISOString(), offline: true, ok, results, failedRequests: failed }, null, 1));
console.log(JSON.stringify({ ok, results, failedRequests: failed }, null, 1));
