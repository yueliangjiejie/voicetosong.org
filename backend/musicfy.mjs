// Legacy provider disabled while the replacement generation service is validated.
// Keep these exports for existing job handlers. No network calls are made.
export function musicfyConfigured() { return false; }
export async function musicfyKeyState() { return "missing"; }
function disabled() { throw new Error("provider_disabled"); }
export async function generateBacking() { return disabled(); }
export async function convertVoice() { return disabled(); }
export async function fetchAudio() { return disabled(); }
export async function listVoices() { return []; }
