// Musicfy API client (https://docs.musicfy.lol). Bearer-token auth; the API
// key lives in the MUSICFY_API_KEY worker secret, never in the source.
// Returned file_urls are deleted after about an hour, so every caller stores
// the bytes it needs in R2 right away.
const API_BASE = "https://api.musicfy.lol/v1";

export function musicfyConfigured(env) {
  return Boolean(env.MUSICFY_API_KEY);
}

// Whether Musicfy accepts the bound key. "missing": no key on this Worker;
// "accepted" / "rejected" (Musicfy answered 401/403): measured by one cheap
// authenticated GET, cached per isolate for 5 minutes; "unverified": the check
// itself failed or timed out, so the key is bound but not proven. The key is
// never returned.
let keyCheck = null;
export async function musicfyKeyState(env) {
  if (!musicfyConfigured(env)) return "missing";
  if (keyCheck && Date.now() - keyCheck.at < 5 * 60 * 1000) return keyCheck.state;
  let state = "unverified";
  try {
    const res = await fetch(`${API_BASE}/usage`, {
      headers: { Authorization: `Bearer ${env.MUSICFY_API_KEY}` },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) state = "accepted";
    else if (res.status === 401 || res.status === 403) state = "rejected";
  } catch {
    state = "unverified";
  }
  keyCheck = { at: Date.now(), state };
  return state;
}

async function musicfyFetch(env, path, init) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.MUSICFY_API_KEY}`, ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`musicfy_${res.status}`);
    err.status = 502;
    err.detail = text.slice(0, 400);
    throw err;
  }
  return res;
}

// POST /generate-music — { prompt, duration } -> [{ file_url, type }]
export async function generateBacking(env, { style, duration }) {
  const { STYLE_PROMPTS } = await import("./styles.mjs");
  const prompt = STYLE_PROMPTS[style] ?? STYLE_PROMPTS.pop;
  const res = await musicfyFetch(env, "/generate-music", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, duration: Math.max(5, Math.round(duration)) }),
  });
  const data = await res.json().catch(() => null);
  const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [data];
  const url = list.find((item) => item?.file_url)?.file_url;
  if (!url) {
    const err = new Error("musicfy_no_file_url");
    err.status = 502;
    throw err;
  }
  return url;
}

// POST /convert-voice — multipart (file, voice_id, isolate_vocals) ->
// [{ file_url, type: vocals|instrumental|combined }]. isolate_vocals keeps the
// backing untouched and re-sings only the vocal line in the chosen voice.
export async function convertVoice(env, { audio, filename, voiceId }) {
  const form = new FormData();
  form.append("file", audio, filename || "mix.mp3");
  if (voiceId) form.append("voice_id", voiceId);
  form.append("isolate_vocals", "true");
  const res = await musicfyFetch(env, "/convert-voice", { method: "POST", body: form });
  const data = await res.json().catch(() => null);
  const list = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [data];
  const pick = list.find((item) => item?.type === "combined") ?? list.find((item) => item?.file_url);
  if (!pick?.file_url) {
    const err = new Error("musicfy_no_file_url");
    err.status = 502;
    throw err;
  }
  return pick.file_url;
}

// GET /voices — the royalty-free / parody / instrument library the tool's
// voice picker lists. Cached in KV-style via a module variable is not reliable
// across isolates; callers cache in D1 or call sparingly.
export async function listVoices(env, types = "parody,royalty_free") {
  const res = await musicfyFetch(env, `/voices?voice_types=${encodeURIComponent(types)}`);
  const data = await res.json().catch(() => null);
  const arr = Array.isArray(data) ? data : Array.isArray(data?.voices) ? data.voices : Array.isArray(data?.data) ? data.data : [];
  return arr;
}

export async function fetchAudio(url) {
  const res = await fetch(url);
  if (!res.ok) {
    const err = new Error("musicfy_fetch_failed");
    err.status = 502;
    throw err;
  }
  return res.arrayBuffer();
}
