import test from "node:test";
import assert from "node:assert/strict";
import { handleApi } from "../backend/api.mjs";

const url = new URL("https://voicetosong.org/api/_site/events");
const post = db => handleApi(new Request(url, {
  method: "POST",
  body: JSON.stringify({ name: "page_view", path: "/", props: { probe: 1 } }),
}), { DB: db }, url);

test("a page view receives a receipt only after storage succeeds", async () => {
  let recorded;
  const stored = await post({ prepare: () => ({ bind: (...row) => ({ run: async () => { recorded = row; } }) }) });
  const { id } = await stored.json();
  assert.equal(stored.status, 200);
  assert.ok(id);
  assert.equal(recorded[0], id);
  assert.deepEqual(JSON.parse(recorded[3]), { probe: 1 });
  const failed = await post({ prepare() { throw new Error("storage offline"); } });
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "event_store_unavailable" });
});
