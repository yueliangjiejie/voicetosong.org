import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.mjs";
import { fixture, origin } from "./gift-fixture.mjs";

const store = "STO_" + "S".repeat(22);
const base = "https://pancake.waffo.ai/consumer/portal/store/" + store;
const request = (env, user = "alice") => worker.fetch(new Request(origin + "/api/pay/portal", {
  headers: { accept: "text/html", cookie: user ? "shipsite_session=" + user : "" },
}), env, {});

test("the portal sends signed-out visitors to Google and returns to billing, never checkout", async t => {
  const {env} = await fixture();
  const network = t.mock.method(globalThis, "fetch", async () => { throw Error("unexpected call"); });
  const res = await request(env, "");
  assert.equal(res.status, 302);
  const redirect = new URL(res.headers.get("location"), origin);
  assert.equal(redirect.pathname, "/api/auth/google/start");
  assert.equal(redirect.searchParams.get("return"), "/api/pay/portal");
  assert.equal(network.mock.callCount(), 0);
});

for (const mode of ["preview", "production"]) {
  test(mode + ": the portal uses the store, signed-in buyer and matching merchant without opening checkout", async t => {
    const {env} = await fixture();
    Object.assign(env, {
      WAFFO_STORE_ID: store, SHIPSITE_ENVIRONMENT: mode,
      PAYMENT_MERCHANT_ID: "MER_" + "P".repeat(22),
      PAYMENT_PRIVATE_KEY: JSON.stringify(env.PAYMENT_TEST_PRIVATE_KEY),
    });
    const calls = [];
    t.mock.method(globalThis, "fetch", async (url, init) => {
      calls.push([url, init.headers["X-Merchant-Id"], JSON.parse(init.body)]);
      return Response.json({data:{portalUrl:base, token:"fixture-token"}});
    });
    const res = await request(env, "bob");
    assert.deepEqual(calls, [["https://api.waffo.ai/v1/actions/auth/issue-session-token",
      mode === "production" ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID,
      {storeId:store, buyerIdentity:"bob", purpose:"portal"}]]);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), base + "#token=fixture-token");
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.equal(res.headers.get("referrer-policy"), "no-referrer");
  });
}

test("missing store never falls back to the merchant", async t => {
  const {env} = await fixture();
  delete env.WAFFO_STORE_ID;
  const network = t.mock.method(globalThis, "fetch", async () => Response.json({}));
  assert.equal((await request(env)).status, 503);
  assert.equal(network.mock.callCount(), 0);
});

test("unusable portal responses never redirect or expose provider details", async t => {
  const {env} = await fixture();
  env.WAFFO_STORE_ID = store;
  const cases = [
    () => Response.json({data:{portalUrl:base}}),
    () => Response.json({data:{token:"private-test"}}),
    () => Response.json({data:{portalUrl:"http://unsafe.invalid",token:"private-test"}}),
    () => Response.json({data:{portalUrl:"https://waffo.ai.unsafe.invalid",token:"private-test"}}),
    () => Response.json({errors:[{message:"private-test"}]}, {status:403}),
    () => { throw Error("private-test"); },
  ];
  let reply;
  t.mock.method(globalThis, "fetch", async () => reply());
  for (reply of cases) {
    const res = await request(env);
    assert.equal(res.status, 502);
    assert.equal(res.headers.has("location"), false);
    const html = await res.text();
    assert.doesNotMatch(html, /private-test|\/api\/pay\/checkout/);
    assert.match(html, /Buyer Portal/);
  }
});
