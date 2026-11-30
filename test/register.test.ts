import { expect, test } from "vitest";
import { citeGate, registerFor } from "../src/lib/register";
import { registerPrompt } from "../src/core/prompts";
import type { Packet } from "../src/core/packet";

const p: Packet = { notice_type: "VALIDATION_NOTICE", window_open: true, days_remaining: 3, items_not_found: [], debt_category: "MEDICAL", user_goal: "NEED_MORE_INFORMATION" };

test("register entries carry ids and official sources", () => {
  const e = registerFor(p);
  expect(e[0]!.id).toBe("R1");
  expect(e.every((x) => x.url.startsWith("https://www.consumerfinance.gov/"))).toBe(true);
});

test("a sentence counts as guidance only when it cites entries that exist", () => {
  const e = registerFor(p);
  const g = citeGate("The collector must tell you how to dispute the debt. [R1]\n- You have 3 days left to dispute in writing [R2].\nThis has no citation.\nThis cites a missing entry [R99]", e);
  expect(g.operative.map((s) => s.text)).toEqual(["The collector must tell you how to dispute the debt.", "You have 3 days left to dispute in writing."]);
  expect(new URL(g.operative[0]!.sources[0]!.uri).hostname).toBe("www.consumerfinance.gov");
  expect(g.operative[0]!.sources[0]!.title).toContain("CFPB");
  expect(g.general.length).toBe(2);
  expect(g.status).toBe("ok");
});

test("the register prompt holds the packet and public entries only", () => {
  const e = registerFor(p);
  const s = registerPrompt(JSON.stringify(p), e);
  expect(s).toContain("R1: When a debt collector first contacts you");
  expect(s).toContain('"days_remaining":3');
});
