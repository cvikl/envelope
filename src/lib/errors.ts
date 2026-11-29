// Third parties fail. Every model call goes through withRetry, and every failure a user can
// see is said in plain words, never as raw error text.

export type FailureKind = "rate-limit" | "offline" | "app-check" | "model-unavailable" | "on-device-unavailable" | "blocked" | "unknown";

export function classify(err: unknown): FailureKind {
  const msg = String((err as { message?: string })?.message ?? err ?? "").toLowerCase();
  const status = (err as { status?: number; customErrorData?: { status?: number } })?.customErrorData?.status ?? (err as { status?: number })?.status;
  if (status === 429 || /429|resource.?exhausted|quota|rate/.test(msg)) return "rate-limit";
  if (status === 403 && /app.?check/.test(msg)) return "app-check";
  if (/app.?check/.test(msg)) return "app-check";
  if (status === 404 || /not found|is not supported|unknown model/.test(msg)) return "model-unavailable";
  if (status === 503 || status === 500 || /overloaded|unavailable|503|500/.test(msg)) return "model-unavailable";
  if (/on-device|on device|languagemodel|not available on this device|only_on_device/.test(msg)) return "on-device-unavailable";
  if (/failed to fetch|network|offline|err_internet/.test(msg)) return "offline";
  if (/blocked by the guard/.test(msg)) return "blocked";
  return "unknown";
}

export const PLAIN: Record<FailureKind, string> = {
  "rate-limit": "The cloud service is busy right now. Envelope tried again and could not get through. Everything on this device still works; try the explanation again in a minute.",
  offline: "This device is offline. Everything that runs on the device still works. The sourced explanation waits until you are online.",
  "app-check": "The cloud service did not accept this copy of the app. The device-side steps still work.",
  "model-unavailable": "The cloud model did not answer. Envelope shows the official CFPB guidance below instead.",
  "on-device-unavailable": "Gemini Nano is not available in this browser, so the letter is read by fixed rules on this device instead. The letter still stays on this device.",
  blocked: "Envelope stopped the request because it contained something that must stay on this device.",
  unknown: "Something went wrong. Nothing was sent that you did not approve. The device-side steps still work.",
};

const RETRYABLE: FailureKind[] = ["rate-limit", "model-unavailable", "offline"];

export async function withRetry<T>(fn: () => Promise<T>, opts: { tries?: number; baseMs?: number; onRetry?: (n: number, k: FailureKind) => void } = {}): Promise<T> {
  const tries = opts.tries ?? 3;
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      const k = classify(e);
      if (!RETRYABLE.includes(k) || i === tries - 1) break;
      opts.onRetry?.(i + 1, k);
      await new Promise((r) => setTimeout(r, (opts.baseMs ?? 800) * 2 ** i));
    }
  }
  throw last;
}
