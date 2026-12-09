// Client for the trial backing bridge, scripts/magenta-backing-server.py.
//
// The bridge's real contract (read from scripts/magenta-backing-server.py,
// which this site never edits): a loopback-only `ThreadingHTTPServer`
// that serves `do_POST` for exactly `self.path == "/v1/backing"` and
// `Authorization: Bearer ${MAGENTA_BRIDGE_TOKEN}` (any other path or token is a
// 404). It reads a JSON body of at most 256 bytes: `id` matching
// `[a-f0-9]{8,32}`, `style` one of its three style keys and `duration` of the
// Python type int in 5..30 — and nothing else. It generates the instrumental
// only and returns those MP3 bytes; the visitor's own take is mixed under it
// afterwards, by the visitor's browser, and uploaded to /api/generate/:id/mix.
//
// A 400 from it therefore means one of exactly four things (a body over 256
// bytes, a bad id, a bad style, a bad duration), and every one of them is
// derived in one place below so a job that cannot satisfy the contract never
// reaches the bridge. (The client once sent the take base64-encoded as a
// `source` field, a body of megabytes the bridge answered 400 on every time;
// that field is not in the script's contract and is never sent again.)
// The addressed URL is composed by joining the path onto the configured base
// with URL semantics (not `new URL("/v1/backing", base)`, which drops a path
// prefix such as a tunnel path and sends the POST to a URL the bridge answers
// 400/404 on), and only `/v1/backing` reaches it.
export const MAGENTA_TRIAL_MAX_SECONDS = 30;
export const MAGENTA_STYLES = Object.freeze(["pop", "ballad", "edm"]);
export const BRIDGE_PATH = "/v1/backing";

// The bridge's own style keys; the site's styles map onto them one to one.
const BRIDGE_STYLE = Object.freeze({ pop: "pop", ballad: "ballad", edm: "edm" });

// A bridge URL this client can talk to: https, host present, token of the
// length the bridge itself requires (it exits at start below 32 characters).
// The token length is not enforced here so a test or a local run with a short
// token still produces the bridge's own answer instead of a silent skip.
export function magentaConfigured(env) {
  const url = env?.MAGENTA_BACKING_URL;
  const token = env?.MAGENTA_BRIDGE_TOKEN;
  if (!url || !token) return false;
  try {
    const base = new URL(String(url).trim());
    return base.protocol === "https:" && Boolean(base.host);
  } catch {
    return false;
  }
}

// Join the bridge path onto the configured base, keeping its path prefix and
// ignoring a query or hash on the base.
export function bridgeUrl(base) {
  const url = new URL(String(base).trim());
  if (url.protocol !== "https:") throw Object.assign(new Error("magenta_https_required"), { code: "magenta_https_required" });
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${BRIDGE_PATH}`;
  url.search = "";
  url.hash = "";
  return url;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// A job id the bridge accepts: 8-32 lowercase hex characters, stable for one
// D1 job id. D1 ids are random tokens (base64url, mixed case), so the D1 id is
// never sent as is.
export async function bridgeJobId(jobId) {
  const hex = await sha256Hex(`magenta:${String(jobId ?? "")}`);
  if (!/^[a-f0-9]{8,32}$/.test(hex.slice(0, 16))) throw new Error("magenta_bad_request");
  return hex.slice(0, 16);
}

// The bridge checks `type(seconds) is int`, so the value is floored to a whole
// number here and clamped into its window rather than rounded up past it.
// Rounding, not truncation: an 8.4 s take must ask for 8 s, not 8 s of audio
// started at 0 and the old Math.ceil taking it to 9 (the caller clamps the take
// to this length when it mixes).
export function bridgeDuration(duration) {
  const seconds = Math.round(Number(duration));
  if (!Number.isInteger(seconds) || seconds < 5 || seconds > MAGENTA_TRIAL_MAX_SECONDS) {
    throw Object.assign(new Error("magenta_duration_limit"), { code: "magenta_duration_limit" });
  }
  return seconds;
}

function bridgeStyle(style) {
  const key = String(style ?? "").toLowerCase();
  if (!BRIDGE_STYLE[key]) throw Object.assign(new Error("magenta_bad_request"), { code: "magenta_bad_request" });
  return BRIDGE_STYLE[key];
}

// The exact JSON body the bridge validates, as a string of at most 256 bytes
// (the script rejects a longer body with 400 before it reads any field). It
// carries the three fields and only the three fields: id, style, duration.
export function bridgeRequestBody({ id, style, duration }) {
  const body = JSON.stringify({ id, style: bridgeStyle(style), duration: bridgeDuration(duration) });
  if (new TextEncoder().encode(body).length > 256) throw Object.assign(new Error("magenta_body_too_large"), { code: "magenta_body_too_large" });
  return body;
}

// Generate one instrumental backing on the trial bridge. 200 answers the MP3
// bytes, 202 a kept wait (still generating), 503 a bridge that is full or
// holds an error for this id, anything else a hard failure that fails closed.
export async function generateMagentaBacking(env, { jobId, style, duration }, fetcher = fetch) {
  if (!magentaConfigured(env)) throw Object.assign(new Error("magenta_not_configured"), { code: "magenta_not_configured" });
  const id = await bridgeJobId(jobId);
  const url = bridgeUrl(env.MAGENTA_BACKING_URL);
  const body = bridgeRequestBody({ id, style, duration });
  let res;
  try {
    res = await fetcher(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${String(env.MAGENTA_BRIDGE_TOKEN).trim()}`,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body,
      // No AbortSignal and no timeout: the render is slow (minutes): nothing here cuts it off. A Worker that
      // is recycled underneath drops the fetch, and that is a retry, not a
      // verdict on the job (the bridge keeps rendering and answers the same
      // id with the finished MP3, or 202 while it is still working).
    });
  } catch (err) {
    // Cut off (isolate recycled, tunnel reset): the job keeps waiting.
    throw await bridgeAnswer("magenta_unreachable", null, err, { waiting: true, retryAfter: 5 });
  }
  const retryAfter = Number(res.headers.get("Retry-After")) || 0;
  if (res.status === 202) {
    // Still generating for this id: the bridge renders in its own thread and
    // holds the result, so the same request is repeated after its Retry-After.
    throw await bridgeAnswer("magenta_bridge_queued", res, null, { waiting: true, retryAfter: retryAfter || 8 });
  }
  if (res.status === 503) {
    throw await bridgeAnswer("magenta_bridge_busy", res, null, { waiting: true, retryAfter: retryAfter || 20 });
  }
  if (res.status === 400) {
    // A contract refusal is kept with the job (status and body) and retried
    // per Retry-After; the wall-clock deadline, not this answer, ends the job.
    throw await bridgeAnswer("magenta_http_400", res, null, { waiting: true, retryAfter: retryAfter || 30 });
  }
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    // Wrong path or token: final until the site's configuration changes.
    throw await bridgeAnswer(`magenta_http_${res.status}`, res, null, { hard: true });
  }
  if (res.status !== 200) {
    throw await bridgeAnswer(`magenta_http_${res.status}`, res, null, { waiting: true, retryAfter: retryAfter || 20 });
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!looksLikeMp3(bytes)) throw await bridgeAnswer("magenta_http_200", res, bytes, { waiting: true, retryAfter: 15 });
  return bytes;
}

// The bridge's exact answer, kept on the error the caller stores with the job:
// its HTTP status and the first characters of its body (text, or the bytes'
// length when the body is not text), never more than 500 characters.
export const ANSWER_MAX_CHARS = 500;
async function bridgeAnswer(reason, res, bytes, flags) {
  const err = new Error(reason);
  err.code = reason;
  err.status = res?.status ?? null;
  let text = "";
  try {
    if (res) text = new TextDecoder().decode(new Uint8Array(await res.arrayBuffer()).slice(0, ANSWER_MAX_CHARS * 4));
    else if (bytes) text = `non-MP3 body of ${bytes.length} bytes`;
    else text = "";
  } catch {
    text = "";
  }
  err.body = String(text).slice(0, ANSWER_MAX_CHARS);
  Object.assign(err, flags);
  return err;
}

// Real MP3 audio, not an HTML error page or an empty body: an ID3 tag, or a
// frame header sync (11 set bits) in the first bytes.
export function looksLikeMp3(bytes) {
  if (!bytes || bytes.length < 64) return false;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return true;
  for (let i = 0; i < Math.min(bytes.length - 1, 512); i += 1) {
    if (bytes[i] === 0xff && (bytes[i + 1] & 0xe0) === 0xe0) return true;
  }
  return false;
}
