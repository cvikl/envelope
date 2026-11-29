// Integration test through the REAL Firebase AI Logic JS SDK (browser build), with the two
// outside boundaries replaced: Chrome's LanguageModel (Gemini Nano) and the network (fetch).
// It shows which inference mode runs where, and what the SDK actually puts on the wire.
// These are test doubles at the SDK boundary, not a live run; the live run is in the README.

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { scanRequest } from "../src/core/guard";
import { buildPacket, decide } from "../src/core/decide";
import { numberLines, formatLine } from "../src/core/lines";

const LETTER = numberLines(
  [
    "Harbor Point Recovery LLC is a debt collector. We are trying to collect a debt that you owe to Riverside General Hospital.",
    "To: Jordan A. Sample, 417 Linden Avenue, Apt 3B, Dayton, OH 45402. Reference: 584-345",
    "As of March 2, 2026, you owed: $2,234.56",
    "Total amount of the debt now: $2,284.56",
    "Unless you notify this office within thirty (30) days after receiving this notice that you dispute the validity of this debt",
  ].map((text) => ({ text })),
);

interface Prompted {
  system: string;
  input: string;
  constraint: unknown;
}
const prompted: Prompted[] = [];
let availability = "available";

function fakeLanguageModel() {
  return {
    availability: async () => availability,
    create: async (opts: { initialPrompts?: { content: { value: string }[] }[] }) => ({
      prompt: async (contents: { content: { value: string }[] }[], promptOptions?: { responseConstraint?: unknown }) => {
        const system = opts.initialPrompts?.[0]?.content?.[0]?.value ?? "";
        const input = contents.map((c) => c.content.map((p) => p.value).join("")).join("\n");
        prompted.push({ system, input, constraint: promptOptions?.responseConstraint });
        if (/end of the period/.test(system)) return JSON.stringify({ kind: "RULE_ONLY", line: 5, date_as_printed: null });
        if (/letter_type/.test(system)) return JSON.stringify({ letter_type: "VALIDATION_NOTICE", debt_category: "MEDICAL", court_signal_lines: [] });
        if (/For each item/.test(system)) return JSON.stringify({ items: [{ item: "CURRENT_AMOUNT", state: "FOUND", line: 4 }, { item: "FEES_SINCE_ITEMIZATION", state: "NOT_FOUND_IN_REVIEWED_TEXT", line: null }] });
        if (/line of the debt collector/.test(system)) return JSON.stringify({ collector_line: 1, creditor_line: 1, current_amount_line: 4, reference_line: 2 });
        return "An on-device answer.";
      },
      destroy() {},
    }),
  };
}

const sent: { url: string; body: string }[] = [];
const GROUNDED = {
  candidates: [
    {
      content: { role: "model", parts: [{ text: "If you dispute in writing within the period, the collector must pause collection until it verifies the debt." }] },
      finishReason: "STOP",
      groundingMetadata: {
        searchEntryPoint: { renderedContent: "<div>Google Search suggestions</div>" },
        groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/x", title: "consumerfinance.gov" } }],
        groundingSupports: [{ segment: { startIndex: 0, endIndex: 100, text: "If you dispute in writing within the period, the collector must pause collection until it verifies the debt." }, groundingChunkIndices: [0] }],
      },
    },
  ],
};

beforeAll(() => {
  vi.stubEnv("VITE_FIREBASE_API_KEY", "test-key-not-real");
  vi.stubEnv("VITE_FIREBASE_PROJECT_ID", "envelope-test");
  vi.stubEnv("VITE_FIREBASE_APP_ID", "1:111111111111:web:test");
  vi.stubEnv("VITE_APPCHECK_DEBUG", "false");
  (globalThis as unknown as { LanguageModel: unknown }).LanguageModel = fakeLanguageModel();
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? init.body : "";
    if (String(url).includes("firebasevertexai.googleapis.com")) {
      sent.push({ url: String(url), body });
      return new Response(JSON.stringify(GROUNDED), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
});

afterEach(() => {
  prompted.length = 0;
  sent.length = 0;
  availability = "available";
});

describe("Firebase AI Logic hybrid inference, through the real SDK", () => {
  it("reading the letter runs ONLY_ON_DEVICE with structured output, and nothing touches the network", async () => {
    const { nanoRead } = await import("../src/reader");
    const { extraction, trace } = await nanoRead(LETTER);
    expect(trace.map((t) => t.inferenceSource)).toEqual(["on_device", "on_device", "on_device", "on_device"]);
    expect(sent).toHaveLength(0);
    expect(prompted.every((p) => p.constraint && typeof p.constraint === "object")).toBe(true);
    expect(prompted[0].input).toContain(formatLine(LETTER[0]));
    expect(extraction.deadline).toEqual({ kind: "RULE_ONLY", line: 5, date_as_printed: null });
  });

  it("when Gemini Nano is not available, ONLY_ON_DEVICE refuses instead of falling back to the cloud", async () => {
    availability = "unavailable";
    const { nanoRead } = await import("../src/reader");
    await expect(nanoRead(LETTER)).rejects.toThrow();
    expect(sent).toHaveLength(0);
  });

  it("the explanation runs ONLY_IN_CLOUD with Google Search grounding, and the wire carries the packet and nothing else from the case", async () => {
    const { explain } = await import("../src/explain");
    const { nanoRead } = await import("../src/reader");
    const { extraction } = await nanoRead(LETTER);
    const packet = buildPacket(decide(extraction, LETTER, "2026-11-29", "gemini-nano"), "NEED_MORE_INFORMATION");
    const secrets = { savedDetails: ["Jordan A. Sample", "417 Linden Avenue, Apt 3B"], letterLines: LETTER.map((l) => l.text) };
    const r = await explain(packet, secrets);
    expect(r.inferenceSource).toBe("in_cloud");
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0].body);
    expect(body.tools).toEqual([{ googleSearch: {} }]);
    const userText = body.contents.map((c: { parts: { text: string }[] }) => c.parts.map((p) => p.text).join("")).join("");
    expect(userText).toBe(`Packet:\n${JSON.stringify(packet)}`);
    // The real body, scanned the same way evidence.ts scans it in the browser.
    expect(scanRequest(sent[0].body, secrets)).toEqual([]);
    for (const l of LETTER) expect(sent[0].body).not.toContain(l.text.slice(0, 30));
    expect(sent[0].body).not.toMatch(/Jordan|Linden|2,284|584-345|Harbor Point|Riverside/);
    // Gate works on the real response shape.
    expect(r.gate.status).toBe("ok");
    expect(r.gate.operative[0].sources[0].publisher).toBe("consumerfinance.gov");
    expect(r.gate.searchEntryPointHtml).toContain("Google Search suggestions");
  });

  it("question chips run PREFER_ON_DEVICE: on the device when Nano is ready, in the cloud with only the packet and the chip code when not", async () => {
    const { answerChip } = await import("../src/explain");
    const packet = { schema: "envelope.packet.v1", notice_type: "VALIDATION_NOTICE", window_open: false, end_date_printed: false, days_remaining: null, not_found: [], debt_category: "MEDICAL", user_goal: "NOT_MY_DEBT" } as const;
    const secrets = { savedDetails: [], letterLines: LETTER.map((l) => l.text) };
    const onDevice = await answerChip({ ...packet, not_found: [] }, "HOW_DO_I_SEND_THIS", secrets, true);
    expect(onDevice.inferenceSource).toBe("on_device");
    expect(sent).toHaveLength(0);
    availability = "unavailable";
    const inCloud = await answerChip({ ...packet, not_found: [] }, "HOW_DO_I_SEND_THIS", secrets, true);
    expect(inCloud.inferenceSource).toBe("in_cloud");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toContain("HOW_DO_I_SEND_THIS");
    expect(scanRequest(sent[0].body, secrets)).toEqual([]);
  });

  it("a chip is never sent to the cloud when the user kept the packet on the device", async () => {
    const { answerChip } = await import("../src/explain");
    availability = "unavailable";
    const packet = { schema: "envelope.packet.v1", notice_type: "VALIDATION_NOTICE", window_open: false, end_date_printed: false, days_remaining: null, not_found: [], debt_category: "MEDICAL", user_goal: "NOT_MY_DEBT" } as const;
    await expect(answerChip({ ...packet, not_found: [] }, "HOW_DO_I_SEND_THIS", { savedDetails: [], letterLines: [] }, false)).rejects.toThrow();
    expect(sent).toHaveLength(0);
  });

  it("option explanations run PREFER_IN_CLOUD", async () => {
    const { explainOption } = await import("../src/explain");
    const packet = { schema: "envelope.packet.v1", notice_type: "VALIDATION_NOTICE", window_open: false, end_date_printed: false, days_remaining: null, not_found: [], debt_category: "MEDICAL", user_goal: "NOT_MY_DEBT" } as const;
    const r = await explainOption({ ...packet, not_found: [] }, "NOT_MY_DEBT", { savedDetails: [], letterLines: [] });
    expect(r.inferenceSource).toBe("in_cloud");
    expect(sent).toHaveLength(1);
  });

  it("the guard blocks a packet with an invented free-text value before any request", async () => {
    const { explain } = await import("../src/explain");
    const bad = { schema: "envelope.packet.v1", notice_type: "VALIDATION_NOTICE", window_open: false, end_date_printed: false, days_remaining: null, not_found: [], debt_category: "Jordan Sample", user_goal: "NOT_MY_DEBT" };
    await expect(explain(bad as never, { savedDetails: [], letterLines: [] })).rejects.toThrow(/blocked by the guard/);
    expect(sent).toHaveLength(0);
  });
});
