import assert from "node:assert/strict";
import test from "node:test";
import { reviewGeneratedAudio, mayReleaseSong, mayPlayBacking } from "../backend/moderation.mjs";

const audio = Uint8Array.from([0x49, 0x44, 0x33, 0x01]);
const env = { GEMINI_API_KEY: "test-key" };

test("sends real audio bytes and accepts a structured allow verdict", async () => {
  let request;
  const verdict = await reviewGeneratedAudio(env, audio, async (url, init) => {
    request = { url, init };
    return Response.json({ id: "review-123", output_text: JSON.stringify({ heard_audio: true, decision: "allow", reason: "No unsafe content heard" }) });
  });
  assert.equal(verdict.decision, "allow");
  assert.equal(verdict.requestId, "review-123");
  const body = JSON.parse(request.init.body);
  assert.equal(body.input[1].data, "SUQzAQ==");
  assert.equal(body.input[1].mime_type, "audio/mp3");
});

test("returns a real block verdict instead of treating any response as approval", async () => {
  const verdict = await reviewGeneratedAudio(env, audio, async () =>
    Response.json({ output_text: JSON.stringify({ heard_audio: true, decision: "block", reason: "Unsafe lyrics" }) }),
  );
  assert.equal(verdict.decision, "block");
});

test("rejects unverifiable verdicts and unavailable providers", async () => {
  await assert.rejects(() => reviewGeneratedAudio({}, audio), /moderation_not_configured/);
  await assert.rejects(() => reviewGeneratedAudio(env, audio, async () => new Response(null, { status: 503 })), /moderation_http_503/);
  await assert.rejects(() => reviewGeneratedAudio(env, audio, async () =>
    Response.json({ output_text: JSON.stringify({ heard_audio: false, decision: "allow", reason: "Unsure" }) }),
  ), /moderation_invalid_verdict/);
});

test("playback gates reject pending, blocked, errored and legacy songs", () => {
  for (const state of [undefined, "pending", "block", "review", "error"]) {
    assert.equal(mayReleaseSong({ status: "done", song_moderation: state }), false);
    assert.equal(mayPlayBacking({ backing_moderation: state }), false);
  }
  assert.equal(mayReleaseSong({ status: "working", song_moderation: "allow" }), false);
  assert.equal(mayReleaseSong({ status: "done", song_moderation: "allow" }), true);
  assert.equal(mayPlayBacking({ backing_moderation: "allow" }), true);
});
