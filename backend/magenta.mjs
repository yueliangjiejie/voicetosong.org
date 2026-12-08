import { STYLE_PROMPTS } from "./styles.mjs";

export const MAGENTA_TRIAL_MAX_SECONDS = 30;

export function magentaConfigured(env) {
  return Boolean(env.MAGENTA_BACKING_URL && env.MAGENTA_BRIDGE_TOKEN);
}

// Retry-After in seconds (a number of seconds or an HTTP date); null if absent.
function secondsUntil(value) {
  if (!value) return null;
  const n = Number(value);
  if (Number.isFinite(n)) return Math.max(1, Math.min(n, 120));
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(1, Math.min(Math.ceil((at - Date.now()) / 1000), 120)) : null;
}

export async function generateMagentaBacking(env, { jobId, style, duration }, fetcher = fetch) {
  if (!magentaConfigured(env)) throw new Error("magenta_not_configured");
  if (!/^[a-f0-9]{8,32}$/.test(jobId) || !STYLE_PROMPTS[style]) throw new Error("magenta_bad_request");
  const seconds = Math.ceil(duration);
  if (seconds < 5 || seconds > MAGENTA_TRIAL_MAX_SECONDS) throw new Error("magenta_duration_limit");
  const endpoint = new URL("/v1/backing", env.MAGENTA_BACKING_URL);
  if (endpoint.protocol !== "https:") throw new Error("magenta_https_required");
  const response = await fetcher(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.MAGENTA_BRIDGE_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ id: jobId, style, duration: seconds }),
    signal: AbortSignal.timeout(25000),
  });
  // 202: the bridge has queued the job; its 20-task table is full or a job
  // failed: 503. Both are waits the Worker keeps with the job and retries.
  if (response.status === 202) {
    const err = new Error("magenta_bridge_queued");
    err.retryAfter = secondsUntil(response.headers.get("Retry-After"));
    err.waiting = true;
    throw err;
  }
  if (response.status === 503) {
    // The bridge's 20-task table is full or its moderation check is down: the
    // job keeps waiting and the Worker retries (see backend/api.mjs).
    const err = new Error("magenta_bridge_busy");
    err.retryAfter = secondsUntil(response.headers.get("Retry-After")) ?? 20;
    err.waiting = true;
    throw err;
  }
  if (!response.ok || response.headers.get("Content-Type")?.split(";")[0] !== "audio/mpeg") {
    throw new Error(`magenta_http_${response.status}`);
  }
  const bytes = await response.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > 14_000_000) throw new Error("magenta_bad_audio");
  return bytes;
}
