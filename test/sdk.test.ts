// Integration test through the REAL Firebase AI Logic JS SDK (browser build), with the two
// outside boundaries replaced: Chrome's LanguageModel (Gemini Nano) and the network (fetch).
// It shows which inference mode runs where, and what the SDK actually puts on the wire.
// These are test doubles at the SDK boundary, not a live run.

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { SAMPLE_PRINTED_DATE } from "../src/core/samples";
import { guardOutbound } from "../src/core/guard";
import { buildPacket, reviewRecord } from "../src/core/record";
import { cloudPrompt } from "../src/core/prompts";
import { scanRequest } from "../src/lib/requestScan";

const today = { y: 2026, m: 11, d: 29 };
const RECORD = {
  notice_type: "VALIDATION_NOTICE", debt_category: "MEDICAL",
  dispute_end: { kind: "PRINTED_DATE", line: 9, date_text: "December 2, 2026" },
  checklist: [{ item: "CURRENT_AMOUNT", state: "FOUND", line: 8 }, { item: "ITEMIZATION", state: "NOT_FOUND", line: null }],
};

const prompted: { input: string; constraint: unknown }[] = [];
let availability = "available";
function fakeLanguageModel() {
  return {
    availability: async () => availability,
    create: async () => ({
      prompt: async (contents: { content: { value: string }[] }[], promptOptions?: { responseConstraint?: unknown }) => {
        const input = contents.map((c) => c.content.map((p) => p.value).join("")).join("\n");
        prompted.push({ input, constraint: promptOptions?.responseConstraint });
        return promptOptions?.responseConstraint ? JSON.stringify(RECORD) : "An on-device answer.";
      },
      destroy() {},
    }),
  };
}

const sent: { url: string; body: string }[] = [];
const GROUNDED = {
  candidates: [{
    content: { role: "model", parts: [{ text: "If you dispute in writing within the period, the collector must pause collection until it verifies the debt." }] },
    finishReason: "STOP",
    groundingMetadata: {
      searchEntryPoint: { renderedContent: "<div>Google Search suggestions</div>" },
      groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/x", title: "consumerfinance.gov" } }],
      groundingSupports: [{ segment: { startIndex: 0, endIndex: 100, text: "If you dispute in writing within the period, the collector must pause collection until it verifies the debt." }, groundingChunkIndices: [0] }],
    },
  }],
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
afterEach(() => { prompted.length = 0; sent.length = 0; availability = "available"; });

const guarded = (goal: "DO_NOT_RECOGNISE" | "STOP_CONTACT" = "DO_NOT_RECOGNISE") => {
  const g = guardOutbound(buildPacket(reviewRecord(RECORD, SAMPLE_PRINTED_DATE, today), goal));
  if (!g.ok) throw new Error(g.reasons.join());
  return g.body;
};

describe("Firebase AI Logic hybrid inference, through the real SDK", () => {
  it("reading the letter runs ONLY_ON_DEVICE with structured output, and nothing touches the network", async () => {
    const { readOnDevice } = await import("../src/ai/read");
    const r = await readOnDevice(SAMPLE_PRINTED_DATE);
    expect(r.source).toBe("on_device");
    expect(sent).toHaveLength(0);
    expect(prompted[0].constraint).toBeTruthy();
    expect(prompted[0].input).toContain("9: You can dispute all or part of the debt.");
    expect(reviewRecord(r.raw, SAMPLE_PRINTED_DATE, today).deadline.state).toBe("confirmed");
  });

  it("when Gemini Nano is not available, ONLY_ON_DEVICE refuses instead of falling back to the cloud", async () => {
    availability = "unavailable";
    const { readOnDevice } = await import("../src/ai/read");
    await expect(readOnDevice(SAMPLE_PRINTED_DATE)).rejects.toThrow();
    expect(sent).toHaveLength(0);
  });

  it("the explanation runs ONLY_IN_CLOUD with Search grounding; the wire carries the fixed prompt and the six fields, nothing else", async () => {
    const { explainRules, setScanIdentity } = await import("../src/ai/packetCalls");
    setScanIdentity({ name: "Maria Delgado", address: "1427 Pinecrest Ave, Dayton, OH 45402", account: "8841-2207-4471", extra: ["$1,284.60"] });
    const body = guarded();
    const r = await explainRules(body);
    expect(r.inferenceSource).toBe("in_cloud");
    expect(sent).toHaveLength(1);
    const wire = JSON.parse(sent[0].body);
    expect(wire.tools).toEqual([{ googleSearch: {} }]);
    const userText = wire.contents.map((c: { parts: { text: string }[] }) => c.parts.map((p) => p.text).join("")).join("");
    expect(userText).toBe(cloudPrompt(body));
    expect(Object.keys(JSON.parse(body))).toEqual(["notice_type", "window_open", "days_remaining", "items_not_found", "debt_category", "user_goal"]);
    expect(scanRequest(sent[0].body, { savedDetails: ["Maria Delgado", "1427 Pinecrest Ave", "8841-2207-4471", "$1,284.60"], letterLines: SAMPLE_PRINTED_DATE })).toEqual([]);
    expect(sent[0].body).not.toMatch(/Delgado|Pinecrest|8841|1,284|Northgate|Lakeside/);
    expect(r.gate.status).toBe("ok");
    expect(r.gate.operative[0].sources[0].publisher).toBe("consumerfinance.gov");
  });

  it("question chips run PREFER_ON_DEVICE: on the device when Nano is ready, in the cloud with only the packet and a fixed question when not", async () => {
    const { answerChip } = await import("../src/ai/packetCalls");
    const onDevice = await answerChip(guarded(), "WHAT_SHOULD_I_KEEP");
    expect(onDevice.inferenceSource).toBe("on_device");
    expect(sent).toHaveLength(0);
    availability = "unavailable";
    const inCloud = await answerChip(guarded(), "WHAT_SHOULD_I_KEEP");
    expect(inCloud.inferenceSource).toBe("in_cloud");
    expect(sent).toHaveLength(1);
    expect(sent[0].body).not.toMatch(/Delgado|Pinecrest|8841/);
  });

  it("the four options run PREFER_IN_CLOUD", async () => {
    const { explainOptions } = await import("../src/ai/packetCalls");
    const r = await explainOptions(guarded("STOP_CONTACT"));
    expect(r.inferenceSource).toBe("in_cloud");
    expect(sent).toHaveLength(1);
  });

  it("an identity value in the prompt is blocked before any request", async () => {
    const { explainRules, setScanIdentity } = await import("../src/ai/packetCalls");
    setScanIdentity({ name: "Maria Delgado" });
    await expect(explainRules(guarded().replace("MEDICAL", "Maria Delgado"))).rejects.toThrow(/Blocked before sending/);
    expect(sent).toHaveLength(0);
  });

  it("an address with words from our own prompt (State Street, Federal Way) does not block a clean call", async () => {
    const { explainRules, setScanIdentity } = await import("../src/ai/packetCalls");
    setScanIdentity({ name: "Pat Person", address: "100 State Street, Federal Way, WA 98003", extra: ["100 State Street, Federal Way, WA 98003", "Plain Road"] });
    await expect(explainRules(guarded())).resolves.toBeTruthy();
    expect(sent).toHaveLength(1);
  });

  it("a packet changed after the guard (an extra field, or not in its checked form) is blocked before any request", async () => {
    const { explainRules, explainOptions, answerChip, setScanIdentity } = await import("../src/ai/packetCalls");
    setScanIdentity({});
    const body = guarded();
    const extra = JSON.stringify({ ...JSON.parse(body), note: "hello" });
    const reordered = JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(body)).reverse()));
    for (const bad of [extra, reordered, "not json"]) {
      await expect(explainRules(bad)).rejects.toThrow(/Blocked before sending/);
      await expect(explainOptions(bad)).rejects.toThrow(/Blocked before sending/);
      await expect(answerChip(bad, "WHAT_SHOULD_I_KEEP")).rejects.toThrow(/Blocked before sending/);
    }
    expect(sent).toHaveLength(0);
  });
});
