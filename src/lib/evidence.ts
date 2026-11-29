// Request evidence. Envelope records the exact body of every request the Firebase AI Logic SDK
// sends to its cloud endpoint, at the fetch boundary, and runs the guard on that body before it
// leaves. If the body fails the guard, the request is not sent. Headers (API key, App Check
// token) are never recorded. Chrome DevTools > Network shows the same request independently.

import { scanRequest, type Secrets } from "./requestScan";

export interface CapturedRequest {
  at: string;
  endpoint: string;
  body: string;
  bytes: number;
  guard: "passed" | "blocked";
  reasons: string[];
}

const ENDPOINT = "firebasevertexai.googleapis.com";
const captured: CapturedRequest[] = [];
let secrets: Secrets = { savedDetails: [], letterLines: [] };
const listeners = new Set<() => void>();

export const setSecrets = (s: Secrets) => (secrets = s);
export const requests = () => captured.slice();
export const onRequest = (fn: () => void) => listeners.add(fn);

export function installCapture(): void {
  const orig = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes(ENDPOINT)) return orig(input, init);
    const body = typeof init?.body === "string" ? init.body : init?.body ? "[non-text body]" : "";
    const reasons = scanRequest(body, secrets);
    const u = new URL(url);
    const rec: CapturedRequest = {
      at: new Date().toISOString(),
      endpoint: `${u.host}${u.pathname}`,
      body,
      bytes: new TextEncoder().encode(body).length,
      guard: reasons.length ? "blocked" : "passed",
      reasons,
    };
    captured.push(rec);
    listeners.forEach((f) => f());
    if (reasons.length) throw new Error(`Request blocked by the guard: ${reasons.join(" ")}`);
    return orig(input, init);
  };
}
