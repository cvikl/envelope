// Regression: the guard must not block a clean request because a value on the letter shares a word with our own instructions.
import { it, expect } from "vitest";
import { buildLetters } from "../src/samples/letters";
import { numberLines } from "../src/core/lines";
import { markPrivate } from "../src/core/privacy";
import { scanRequest } from "../src/core/guard";
import { EXPLAIN_SYSTEM, explainUser } from "../src/core/prompts";
it("no false block: the fixed request passes the guard with every value marked on each of the 60 letters", () => {
  const p = { notice_type: "VALIDATION_NOTICE", window_open: true, days_remaining: 23, not_found: ["FEES_SINCE_ITEMIZATION"], debt_category: "MEDICAL", user_goal: "NOT_MY_DEBT" } as const;
  const body = JSON.stringify({ systemInstruction: EXPLAIN_SYSTEM, contents: [{ parts: [{ text: explainUser({ ...p, not_found: [...p.not_found] }) }] }], tools: [{ googleSearch: {} }] });
  const bad: string[] = [];
  for (const l of buildLetters("2026-11-29")) {
    const lines = numberLines(l.rows.flatMap((r) => [r.left, r.right, r.para, r.heading].filter(Boolean).map((text) => ({ text: text! }))));
    const marked = markPrivate(lines).map((m) => m.value);
    const r = scanRequest(body, { savedDetails: marked, letterLines: lines.map((x) => x.text) });
    if (r.length) bad.push(`${l.id}: ${r.join(" ")} [${marked.filter((v) => scanRequest(body, { savedDetails: [v], letterLines: [] }).length).join(" | ")}]`);
  }
  expect(bad).toEqual([]);
});
