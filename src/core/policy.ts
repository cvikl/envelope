// Policy that Remote Config may change. It can only TIGHTEN: switch cloud features off, pick a
// model from the compiled allowlist, pick a compiled prompt version. It can never add a packet
// field, widen a bound or add an approved publisher. Unknown keys are ignored.

export const CLOUD_MODEL_ALLOWLIST = ["gemini-3.5-flash-lite", "gemini-3.8-flash", "gemini-3.5-flash"] as const;
export const PROMPT_VERSIONS = ["explain-v1"] as const;

export interface Policy {
  cloudEnabled: boolean;
  optionsCloudEnabled: boolean;
  chipsCloudFallback: boolean;
  cloudModel: (typeof CLOUD_MODEL_ALLOWLIST)[number];
  promptVersion: (typeof PROMPT_VERSIONS)[number];
}

export const DEFAULT_POLICY: Policy = {
  cloudEnabled: true,
  optionsCloudEnabled: true,
  chipsCloudFallback: true,
  cloudModel: "gemini-3.5-flash-lite",
  promptVersion: "explain-v1",
};

/** Merges remote values into the compiled policy. Booleans can only go from true to false. */
export function tighten(base: Policy, remote: Record<string, unknown>): Policy {
  const off = (cur: boolean, v: unknown) => cur && !(v === false || v === "false");
  const model = typeof remote.cloud_model === "string" && (CLOUD_MODEL_ALLOWLIST as readonly string[]).includes(remote.cloud_model) ? (remote.cloud_model as Policy["cloudModel"]) : base.cloudModel;
  const prompt = typeof remote.prompt_version === "string" && (PROMPT_VERSIONS as readonly string[]).includes(remote.prompt_version) ? (remote.prompt_version as Policy["promptVersion"]) : base.promptVersion;
  return {
    cloudEnabled: off(base.cloudEnabled, remote.cloud_enabled) && !(remote.emergency_off === true || remote.emergency_off === "true"),
    optionsCloudEnabled: off(base.optionsCloudEnabled, remote.options_cloud_enabled),
    chipsCloudFallback: off(base.chipsCloudFallback, remote.chips_cloud_fallback),
    cloudModel: model,
    promptVersion: prompt,
  };
}
