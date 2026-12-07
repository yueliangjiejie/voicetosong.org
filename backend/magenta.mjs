import { STYLE_PROMPTS } from "./styles.mjs";

export const MAGENTA_TRIAL_MAX_SECONDS = 30;

export function magentaConfigured(env) {
  return Boolean(env.MAGENTA_BACKING_URL && env.MAGENTA_BRIDGE_TOKEN);
}

export async function generateMagentaBacking(env, { jobId, style, duration, source }, fetcher = fetch) {
  if (!magentaConfigured(env)) throw new Error("magenta_not_configured");
  if (!/^[a-f0-9]{8,32}$/.test(jobId) || !STYLE_PROMPTS[style]) throw new Error("magenta_bad_request");
  const seconds = Math.ceil(duration);
  if (seconds < 5 || seconds > MAGENTA_TRIAL_MAX_SECONDS) throw new Error("magenta_duration_limit");
  const endpoint = new URL("/v1/backing", env.MAGENTA_BACKING_URL);
  if (endpoint.protocol !== "https:") throw new Error("magenta_https_required");
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.MAGENTA_BRIDGE_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: jobId, style, duration: seconds, source }),
    signal: AbortSignal.timeout(25000),
  });
  if (response.status === 202) return null;
  if (!response.ok || response.headers.get("Content-Type")?.split(";")[0] !== "audio/mpeg") {
    throw new Error(`magenta_http_${response.status}`);
  }
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > 14_000_000) throw new Error("magenta_bad_audio");
  return bytes;
}
