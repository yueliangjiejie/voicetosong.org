// Legacy provider, disabled (source commit 2a1618a "Connect source-guided
// ACE-Step bridge and disable legacy provider"). Song arrangement now runs on
// the self-hosted ACE-Step 1.5 Turbo bridge behind backend/magenta.mjs; nothing
// here may call Musicfy again, whatever MUSICFY_API_KEY holds. Every export
// keeps its old signature so a missed caller fails as a plain
// "provider_disabled" error instead of a ReferenceError.
function disabled() {
  const err = new Error("provider_disabled");
  err.status = 503;
  err.legacyProvider = "musicfy";
  return err;
}

// No key is accepted: the disabled provider is never "configured", so callers
// fall through to the bridge (or to the honest maintenance state).
export function musicfyConfigured() {
  return false;
}

export async function musicfyKeyState() {
  return "disabled";
}

export async function generateBacking() {
  throw disabled();
}

export async function convertVoice() {
  throw disabled();
}

// The library voice catalogue is empty while the legacy provider is off; a
// library voice is then refused by the caller's own availability check.
export async function listVoices() {
  return [];
}

export async function fetchAudio() {
  throw disabled();
}
