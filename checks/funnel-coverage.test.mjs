import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { fixture, job, song } from "./gift-fixture.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(path.join(here, "..", p), "utf8");
const STAGES = ["started", "listened", "checkout_opened", "paid_first_use", "delivered", "downloaded"];

test("the store keeps every event and maps all six funnel stages", async () => {
  const { FUNNEL_STAGES } = await import("../backend/store.mjs");
  const store = read("backend/store.mjs");
  // Storage path: every recorded event reaches shipsite_events.
  assert.match(store, /INSERT INTO shipsite_events/);
  // Aggregation: exactly the six stages, in order, nothing merged away.
  assert.deepEqual(FUNNEL_STAGES.map((s) => s.stage), STAGES);
  for (const stage of STAGES) assert.match(store, new RegExp(`stage: "${stage}"`));
  // The abandoned path is part of the same summary, and nothing a query
  // returns may be dropped from it (the "other" bucket keeps every name).
  assert.match(store, /FROM abandoned_checkouts/);
  assert.match(store, /other/);
});

test("every funnel stage has an emitter on a real interaction path", () => {
  const gifts = read("backend/gifts.mjs");
  const pay = read("backend/pay.mjs");

  // 1 actually started: the song tool's task_start (browser flow) and the
  // gift draft asking for checkout.
  assert.ok(read("checks/voice-flow.cjs").includes("task_start"));
  assert.ok(gifts.includes('"gift_checkout_requested"'));

  // 2 heard the result: the shared-song player and the gift letter playback.
  // Match the emitter itself, not one formatting of it: the player may pass
  // playback props and the call may wrap lines, so only the event name is pinned.
  assert.match(read("components/native/SharePlayer.tsx"), /reportEvent\(\s*"shared_song_play"/);
  assert.ok(read("checks/release-contract.test.mjs").includes("gift_play_ended"));

  // 3 checkout opened, on both funnels (the whole subscription sequence is
  // asserted end to end by checks/conversion.test.mjs).
  assert.ok(gifts.includes('"gift_checkout_opened"'));
  assert.match(pay, /recordEvent\(env,\s*"checkout_started"/);
  assert.match(pay, /recordEvent\(env,\s*"checkout_opened"/);
  const conversion = read("checks/conversion.test.mjs");
  assert.ok(conversion.includes('"checkout_started"'));
  assert.ok(conversion.includes('"checkout_opened"'));

  // 4 paid: only the verified provider webhook records the money.
  assert.ok(gifts.includes('"gift_paid"'));
  assert.match(pay, /recordEvent\(env,\s*"checkout_completed"/);

  // 5 delivered (the fixed miss: served gift files were never recorded).
  assert.match(gifts, /recordEvent\(env,"gift_delivered"/);

  // 6 downloaded (the fixed miss: the buyer's MP3 save was never recorded);
  // the song tool's export signal is kept apart from share by voice-flow.
  assert.match(gifts, /recordEvent\(env,"gift_downloaded"/);
  assert.ok(read("checks/voice-flow.cjs").includes("'export'"));
});

test("the aggregation buckets the six stages and drops nothing", async () => {
  const { funnelSummary } = await import("../backend/store.mjs");
  const rows = [
    { name: "task_start", n: 3 },
    { name: "gift_checkout_opened", n: 2 },
    { name: "gift_paid", n: 1 },
    { name: "gift_delivered", n: 1 },
    { name: "gift_downloaded", n: 1 },
    { name: "page_view", n: 7 },
  ];
  const env = {
    DB: {
      prepare: () => ({
        bind: () => ({
          all: async () => ({ results: rows }),
          first: async () => ({ n: 4 }),
        }),
      }),
    },
  };
  const summary = await funnelSummary(env);
  const byStage = Object.fromEntries(summary.stages.map((s) => [s.stage, s.total]));
  assert.equal(byStage.started, 3);
  assert.equal(byStage.listened, 0);
  assert.equal(byStage.checkout_opened, 2);
  assert.equal(byStage.paid_first_use, 1);
  assert.equal(byStage.delivered, 1);
  assert.equal(byStage.downloaded, 1);
  // An event outside the six stages stays visible; nothing is swallowed.
  assert.deepEqual(summary.other, { page_view: 7 });
  // The abandoned path is read alongside, not filtered away.
  assert.equal(summary.abandoned_open, 4);
});

test("a paid gift is counted at every gift stage: draft, checkout, paid, download, delivery", async (t) => {
  const { call, event, db, provider } = await fixture();
  t.mock.method(globalThis, "fetch", provider);
  // recordEvent swallows a missing table quietly; make the QA rows readable
  // whether or not the shared fixture pre-creates shipsite_events.
  db.exec(
    "CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT, path TEXT, props TEXT, at TEXT, occurred_at TEXT)",
  );
  const count = (name) => db.prepare("SELECT count(*) n FROM shipsite_events WHERE name = ?").get(name).n;

  const id = "a".repeat(32);
  const form = new FormData();
  for (const [k, v] of Object.entries({ source: job, to: "Mom", from: "Ellie", note: "Thank you", lyrics: "Rain\nSun" })) {
    form.set(k, v);
  }

  // Stage 1 + 3: the draft request and the opened checkout session.
  assert.equal((await call("checkout", id, "alice", form)).status, 200);
  assert.equal(count("gift_checkout_requested"), 1);
  assert.equal(count("gift_checkout_opened"), 1);

  // Stage 4: only the verified provider event records the payment.
  assert.equal(count("gift_paid"), 0);
  assert.equal((await (await event(id)).json()).applied, true);
  assert.equal(count("gift_paid"), 1);

  // Stage 6 (fixed miss): the buyer's download is recorded and still serves
  // the bought files.
  const bought = await (await call("download", id, "alice")).formData();
  assert.equal(bought.get("token").length, 48);
  assert.deepEqual(Buffer.from(await bought.get("song").arrayBuffer()), song);
  assert.equal(count("gift_downloaded"), 1);

  // Stage 5 (fixed miss): the recipient's link is recorded exactly once, and
  // a bad link records nothing.
  assert.equal(count("gift_delivered"), 0);
  const opened = await (await call("open", bought.get("token"), "")).formData();
  assert.equal(opened.has("token"), false);
  assert.deepEqual(Buffer.from(await opened.get("song").arrayBuffer()), song);
  assert.equal(count("gift_delivered"), 1);
  assert.equal((await call("open", "f".repeat(48), "")).status, 404);
  assert.equal(count("gift_delivered"), 1);
});
