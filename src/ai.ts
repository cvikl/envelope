// Firebase AI Logic. Every model call in Envelope goes through this file, and each task has
// exactly one inference mode, chosen by how sensitive its input is:
//
//   read letter (classify, deadline, checklist, parties)  ONLY_ON_DEVICE + structured output
//        raw letter text must never have a cloud path
//   question chips                                         PREFER_ON_DEVICE
//        input is the packet and an enum, so the cloud fallback is safe by construction
//   explain federal rules and options with sources         ONLY_IN_CLOUD + Google Search grounding
//        needs the stronger model and current official sources; receives only the approved packet
//   explain each response option                           PREFER_IN_CLOUD
//        better wording in the cloud; offline it falls back to the device, safe because the input is the packet

import { initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } from "firebase/app-check";
import { fetchAndActivate, getAll, getRemoteConfig } from "firebase/remote-config";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, type AI, type GenerativeModel, type LanguageModelCreateOptions } from "firebase/ai";
import { CHECKLIST_SCHEMA, CLASSIFY_SCHEMA, DEADLINE_SCHEMA, PARTIES_SCHEMA, PROMPTS } from "./core/extraction";
import { CHIP_SYSTEM, EXPLAIN_SYSTEM, OPTION_SYSTEM } from "./core/prompts";
import { DEFAULT_POLICY, tighten, type Policy } from "./core/policy";

const env = import.meta.env;

function readConfig(): FirebaseOptions | null {
  const cfg: FirebaseOptions = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
  const placeholder = (v?: string) => !v || /^(paste-|your-)/.test(v) || /^1:0+:web/.test(v);
  if (placeholder(cfg.apiKey) || placeholder(cfg.projectId) || placeholder(cfg.appId)) return null;
  return cfg;
}

export type AppCheckMode = "recaptcha" | "debug" | "off";

function setupAppCheck(app: FirebaseApp): AppCheckMode {
  const enterpriseKey: string | undefined = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
  const v3Key: string | undefined = env.VITE_RECAPTCHA_V3_SITE_KEY;
  const debug: string | undefined = env.VITE_APPCHECK_DEBUG;
  const debugOn = !!debug && debug !== "false";
  if (debugOn) (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = debug === "true" ? true : debug;
  if (enterpriseKey || v3Key) {
    initializeAppCheck(app, { provider: enterpriseKey ? new ReCaptchaEnterpriseProvider(enterpriseKey) : new ReCaptchaV3Provider(v3Key!), isTokenAutoRefreshEnabled: true });
    return debugOn ? "debug" : "recaptcha";
  }
  if (debugOn) {
    initializeAppCheck(app, { provider: new CustomProvider({ getToken: () => Promise.reject(new Error("No App Check provider configured")) }), isTokenAutoRefreshEnabled: true });
    return "debug";
  }
  return "off";
}

const TEXT_EN = [{ type: "text" as const, languages: ["en"] }];
const deviceOptions = (system: string): LanguageModelCreateOptions => ({
  expectedInputs: TEXT_EN,
  expectedOutputs: TEXT_EN,
  initialPrompts: [{ role: "system", content: [{ type: "text", value: system }] }],
});

export interface Runtime {
  cloudReady: boolean;
  appCheck: AppCheckMode;
  projectId: string | null;
  policy: Policy;
  remoteConfig: "loaded" | "defaults" | "off";
  reader: { classify: GenerativeModel; deadline: GenerativeModel; checklist: GenerativeModel; parties: GenerativeModel };
  explain: () => GenerativeModel;
  option: () => GenerativeModel;
  chip: (allowCloud: boolean) => GenerativeModel;
}

let rt: Runtime | null = null;

export async function getRuntime(): Promise<Runtime> {
  if (rt) return rt;
  const cfg = readConfig();
  // Without a Firebase config the app runs device-only: the SDK still drives Gemini Nano
  // (ONLY_ON_DEVICE makes no request), and every cloud step says it is switched off.
  const app = initializeApp(cfg ?? { apiKey: "device-only", projectId: "device-only", appId: "device-only" });
  const appCheck = cfg ? setupAppCheck(app) : "off";
  const ai: AI = getAI(app, { backend: new GoogleAIBackend() });

  let policy = DEFAULT_POLICY;
  let remoteConfig: Runtime["remoteConfig"] = "off";
  if (cfg) {
    try {
      const rc = getRemoteConfig(app);
      rc.settings.minimumFetchIntervalMillis = 3_600_000;
      rc.settings.fetchTimeoutMillis = 4_000;
      await fetchAndActivate(rc);
      const values = Object.fromEntries(Object.entries(getAll(rc)).map(([k, v]) => [k, v.asString()]));
      policy = tighten(DEFAULT_POLICY, values);
      remoteConfig = "loaded";
    } catch {
      remoteConfig = "defaults";
    }
  }

  const onDevice = (system: string, schema: object) =>
    getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE, onDeviceParams: { createOptions: deviceOptions(system), promptOptions: { responseConstraint: schema } } });

  const cloudParams = (system: string, grounded: boolean) => ({
    model: policy.cloudModel,
    systemInstruction: system,
    generationConfig: { temperature: 0.2, maxOutputTokens: 1400 },
    ...(grounded ? { tools: [{ googleSearch: {} }] } : {}),
  });

  rt = {
    cloudReady: !!cfg && policy.cloudEnabled,
    appCheck,
    projectId: cfg?.projectId ?? null,
    policy,
    remoteConfig,
    reader: {
      classify: onDevice(PROMPTS.classify, CLASSIFY_SCHEMA),
      deadline: onDevice(PROMPTS.deadline, DEADLINE_SCHEMA),
      checklist: onDevice(PROMPTS.checklist, CHECKLIST_SCHEMA),
      parties: onDevice(PROMPTS.parties, PARTIES_SCHEMA),
    },
    explain: () => getGenerativeModel(ai, { mode: InferenceMode.ONLY_IN_CLOUD, inCloudParams: cloudParams(EXPLAIN_SYSTEM, true) }),
    option: () =>
      getGenerativeModel(ai, {
        mode: policy.optionsCloudEnabled ? InferenceMode.PREFER_IN_CLOUD : InferenceMode.ONLY_ON_DEVICE,
        inCloudParams: cloudParams(OPTION_SYSTEM, false),
        onDeviceParams: { createOptions: deviceOptions(OPTION_SYSTEM) },
      }),
    chip: (allowCloud: boolean) =>
      getGenerativeModel(ai, {
        mode: allowCloud && policy.chipsCloudFallback ? InferenceMode.PREFER_ON_DEVICE : InferenceMode.ONLY_ON_DEVICE,
        inCloudParams: cloudParams(CHIP_SYSTEM, false),
        onDeviceParams: { createOptions: deviceOptions(CHIP_SYSTEM) },
      }),
  };
  return rt;
}

// ---- Gemini Nano status (read only; a download only starts from the user's click) ----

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

/** Must run inside a user gesture. */
export async function downloadNano(onProgress: (p: number) => void): Promise<void> {
  const r = await getRuntime();
  await r.reader.classify.initializeDeviceModel(onProgress);
}
