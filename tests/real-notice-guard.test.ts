// The real CFPB Model Validation Notice, as read by text recognition (docs/results/real-rules.json):
// a clean request must pass the guard with every value marked on it, and each marked value must be caught.
import { expect, it } from "vitest";
import results from "../docs/results/real-rules.json";
import { numberLines } from "../src/core/lines";
import { markPrivate } from "../src/core/privacy";
import { scanRequest } from "../src/core/guard";
import { EXPLAIN_SYSTEM, explainUser } from "../src/core/prompts";

const real = results.real as unknown as { lines: string[] };
const lines = numberLines(real.lines.map((text: string) => ({ text })));
const marked = markPrivate(lines);
const packet = { notice_type: "VALIDATION_NOTICE", window_open: false, days_remaining: 0, not_found: [], debt_category: "CREDIT_CARD", user_goal: "NEED_MORE_INFORMATION" } as const;
const body = JSON.stringify({ systemInstruction: EXPLAIN_SYSTEM, contents: [{ parts: [{ text: explainUser({ ...packet, not_found: [] }) }] }], tools: [{ googleSearch: {} }] });

it("marks identity values on the real notice", () => {
  const values = marked.map((m) => m.value).join(" | ");
  expect(values).toMatch(/584-345/);
  expect(values).toMatch(/2,234\.56|2,284\.56/);
});
it("a clean request passes the guard with every value marked on the real notice", () => {
  expect(scanRequest(body, { savedDetails: marked.map((m) => m.value), letterLines: real.lines })).toEqual([]);
});
it("each marked value is caught if it leaks", () => {
  const missed = marked.filter((m) => scanRequest(`${body} ${m.value}`, { savedDetails: marked.map((x) => x.value), letterLines: [] }).length === 0);
  expect(missed.map((m) => m.value)).toEqual([]);
});
