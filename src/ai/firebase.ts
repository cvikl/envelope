// Firebase AI Logic. Four model instances, one per inference mode, as in the concept note:
//
//   readModel     ONLY_ON_DEVICE, structured output   the raw letter must never have a cloud path
//   chipModel     PREFER_ON_DEVICE                    input is the guarded packet + a fixed question
//   optionsModel  PREFER_IN_CLOUD                     better wording in the cloud, safe offline fallback
//   explainModel  ONLY_IN_CLOUD + Search grounding    needs current official sources
//
// readModel is imported only by src/ai/read.ts. chipModel, optionsModel and explainModel are
// imported only by src/ai/packetCalls.ts (a test enforces both).

import { initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } from "firebase/app-check";
import { fetchAndActivate, getRemoteConfig, getValue } from "firebase/remote-config";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type LanguageModelCreateOptions } from "firebase/ai";
import { letterRecordSchema } from "../core/prompts";

const env = import.meta.env;

/** Grounding with Google Search needs a paid plan. The free build (VITE_GROUNDING=false, 30 Nov 2026)
 * makes no grounded call: the explanation is the built-in CFPB guidance, the reply options and the
 * question chips still go to Gemini in the cloud from the six coded fields. */
export const GROUNDED = env.VITE_GROUNDING !== "false";

/** The cloud model. Firebase AI Logic's current default for the Gemini Developer API (docs read 29 Nov 2026). */
export const CLOUD_MODEL = "gemini-3.5-flash-lite";

function readConfig(): FirebaseOptions | null {
  const cfg: FirebaseOptions = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
  const placeholder = (v?: string) => !v || /^(paste-|your-)/.test(v);
  return placeholder(cfg.apiKey) || placeholder(cfg.projectId) || placeholder(cfg.appId) ? null : cfg;
}

export type AppCheckMode = "recaptcha-enterprise" | "recaptcha-v3" | "debug" | "off";

function setupAppCheck(app: FirebaseApp): AppCheckMode {
  const enterpriseKey: string | undefined = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
  const v3Key: string | undefined = env.VITE_RECAPTCHA_V3_SITE_KEY;
  // Debug provider: only the value "true", only on localhost, and only in the dev server. A debug
  // token string is never read from the environment, so none can be built into the public bundle.
  const debugOn = import.meta.env.DEV && env.VITE_APPCHECK_DEBUG === "true" && typeof location !== "undefined" && ["localhost", "127.0.0.1"].includes(location.hostname);
  // Tokens are fetched on the first cloud call, not at page load.
  const auto = false;
  if (debugOn) {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    initializeAppCheck(app, {
      provider: enterpriseKey ? new ReCaptchaEnterpriseProvider(enterpriseKey) : v3Key ? new ReCaptchaV3Provider(v3Key) : new CustomProvider({ getToken: () => Promise.reject(new Error("no provider")) }),
      isTokenAutoRefreshEnabled: auto,
    });
    return "debug";
  }
  if (enterpriseKey) {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(enterpriseKey), isTokenAutoRefreshEnabled: auto });
    return "recaptcha-enterprise";
  }
  if (v3Key) {
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(v3Key), isTokenAutoRefreshEnabled: auto });
    return "recaptcha-v3";
  }
  return "off";
}

const cfg = readConfig();
// Two Firebase apps. The device app only reads the letter (ONLY_ON_DEVICE) and makes no request.
// The cloud app, with App Check and reCAPTCHA, is created on the first cloud call, after the
// person presses Approve, so nothing reaches Google while a letter is being read (29 Nov 2026).
const deviceApp = initializeApp(cfg ?? { apiKey: "device-only", projectId: "device-only", appId: "device-only" }, "device");
const appCheckPlanned: AppCheckMode = !cfg ? "off" : import.meta.env.DEV && env.VITE_APPCHECK_DEBUG === "true" ? "debug" : env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY ? "recaptcha-enterprise" : env.VITE_RECAPTCHA_V3_SITE_KEY ? "recaptcha-v3" : "off";
/** The App Check provider that starts on the first cloud call. Nothing is loaded at page load. */
export const appCheckMode: AppCheckMode = appCheckPlanned;
export const projectId: string | null = cfg?.projectId ?? null;
/** True when a Firebase config is present. Nothing is fetched to know this. */
export const cloudConfigured = !!cfg;

const TEXT_EN = [{ type: "text" as const, languages: ["en"] }];
const deviceCreate: LanguageModelCreateOptions = { expectedInputs: TEXT_EN, expectedOutputs: TEXT_EN };
const cloudParams = (grounded: boolean) => ({
  model: CLOUD_MODEL,
  generationConfig: { temperature: 0.2, maxOutputTokens: 1400 },
  ...(grounded ? { tools: [{ googleSearch: {} }] } : {}),
});

export const readModel = getGenerativeModel(getAI(deviceApp, { backend: new GoogleAIBackend() }), {
  mode: InferenceMode.ONLY_ON_DEVICE,
  onDeviceParams: { createOptions: deviceCreate, promptOptions: { responseConstraint: letterRecordSchema as unknown as object } },
});

type Model = ReturnType<typeof getGenerativeModel>;
let cloudSide: { app: FirebaseApp; chip: Model; options: Model; explain: Model } | null = null;
/** Created once, on the first cloud call: App Check first, then the three packet-only models. */
function cloud() {
  if (!cloudSide) {
    if (!cfg) throw new Error("The cloud is not set up in this copy of Envelope.");
    const app = initializeApp(cfg, "cloud");
    setupAppCheck(app);
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    cloudSide = {
      app,
      chip: getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE, inCloudParams: cloudParams(false), onDeviceParams: { createOptions: deviceCreate } }),
      options: getGenerativeModel(ai, { mode: InferenceMode.PREFER_IN_CLOUD, inCloudParams: cloudParams(false), onDeviceParams: { createOptions: deviceCreate } }),
      explain: getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: cloudParams(GROUNDED) }),
    };
  }
  return cloudSide;
}
const lazy = (pick: (c: NonNullable<typeof cloudSide>) => Model) => ({ generateContent: (prompt: string) => pick(cloud()).generateContent(prompt) });
export const chipModel = lazy((c) => c.chip);
export const optionsModel = lazy((c) => c.options);
export const explainModel = lazy((c) => c.explain);

// ---- Remote Config: one flag, cloud_enabled. It can only make the app stricter. Fetched on the
// first cloud call (after the person approves), never at page load. ----

export interface CloudPolicy {
  configured: boolean;
  enabled: boolean;
  remoteConfig: "loaded" | "defaults" | "off";
}

let policyPromise: Promise<CloudPolicy> | null = null;

export function cloudPolicy(): Promise<CloudPolicy> {
  if (!policyPromise) {
    policyPromise = (async (): Promise<CloudPolicy> => {
      if (!cfg) return { configured: false, enabled: false, remoteConfig: "off" };
      try {
        const rc = getRemoteConfig(cloud().app);
        rc.settings.minimumFetchIntervalMillis = 3_600_000;
        rc.settings.fetchTimeoutMillis = 4_000;
        rc.defaultConfig = { cloud_enabled: true };
        await fetchAndActivate(rc);
        // Only an explicit false changes anything, and it can only switch the cloud off.
        const off = getValue(rc, "cloud_enabled").asString() === "false";
        return { configured: true, enabled: !off, remoteConfig: "loaded" };
      } catch {
        return { configured: true, enabled: true, remoteConfig: "defaults" };
      }
    })();
  }
  return policyPromise;
}

// ---- Gemini Nano status (read only; a download starts only from the user's click) ----

export type DeviceStatus = "available" | "downloadable" | "downloading" | "unavailable" | "no-api";

export async function deviceStatus(): Promise<DeviceStatus> {
  const lm = (globalThis as unknown as { LanguageModel?: { availability(o?: unknown): Promise<string> } }).LanguageModel;
  if (!lm) return "no-api";
  try {
    const a = await lm.availability({ expectedInputs: TEXT_EN, expectedOutputs: TEXT_EN });
    return a === "available" || a === "downloadable" || a === "downloading" ? a : "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Must run inside a user click (initializeDeviceModel, as the note asks). */
export function downloadNano(onProgress: (fraction: number) => void): Promise<void> {
  return readModel.initializeDeviceModel(onProgress);
}
