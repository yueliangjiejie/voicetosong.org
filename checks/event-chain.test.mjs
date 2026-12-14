import test from "node:test";
import assert from "node:assert/strict";
import { handleApi } from "../backend/api.mjs";

// Per-source event-chain traceability (按来源和版本去重的事件链核对). The client
// kit sends every report to /api/_site/events as { name, path, props, sid },
// where sid is the anonymous 16-hex visit id (only present in session mode
// after consent). The entrance page_view carries the source (referrer host +
// utm_source); task_start / task_complete / task_error carry the attempt or
// job id and the failure reason; paywall_shown carries moment, offer and
// variant. With sid stored, one visit's chain — first start, playable result,
// failure reason, paywall ordering — is reconstructible from the table alone,
// grouped (deduped) by source and variant. Without it those rows cannot be
// joined to a source at all, which was the owner's finding: the missing field
// was the sid column, added in migrations/0011_events_sid.sql.

const SID = "a1b2c3d4e5f60718";
const SID2 = "0f1e2d3c4b5a6978";

function fixture() {
  const rows = [];
  const env = {
    DB: {
      prepare: (sql) => ({
        bind: (...args) => ({
          async run() {
            if (sql.includes("INSERT INTO shipsite_events")) {
              rows.push({ id: args[0], name: args[1], path: args[2], props: args[3] ? JSON.parse(args[3]) : null, at: args[4], occurred_at: args[5], sid: args[6] });
              return;
            }
            throw Error("unexpected write: " + sql);
          },
          async first() { throw Error("unexpected read: " + sql); },
        }),
      }),
    },
  };
  const call = (body) => {
    const url = new URL("/api/_site/events", "https://example.test");
    return handleApi(new Request(url, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }), env, url, {});
  };
  return { call, rows };
}

// The client kit's duplicate rule: one report per name|path|attempt_id|offer|variant|moment.
const dedupeKey = (r) => `${r.name}|${r.path}|${r.props?.attempt_id ?? ""}|${r.props?.offer_id ?? ""}|${r.props?.variant ?? ""}|${r.props?.moment ?? ""}`;

/** Rebuild per visit (sid): ordered chain, first start, result/failure reason, paywall. */
function reconstruct(rows) {
  const byVisit = new Map();
  const seen = new Set();
  for (const r of rows.slice().sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))) {
    const key = `${r.sid ?? ""}|${dedupeKey(r)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!byVisit.has(r.sid)) byVisit.set(r.sid, []);
    byVisit.get(r.sid).push(r);
  }
  return byVisit;
}

test("one visit's chain is reconstructible by sid: source → first start → result/failure → paywall, deduped", async () => {
  const { call, rows } = fixture();
  for (const body of [
    { name: "page_view", path: "/", props: { entrance: true, referrer: "reddit.com", utm_source: "reddit" }, sid: SID },
    { name: "task_start", path: "/", props: { attempt_id: "at1" }, sid: SID },
    { name: "task_start", path: "/", props: { attempt_id: "at1" }, sid: SID }, // duplicate, same key
    { name: "task_complete", path: "/", props: { job_id: "j1", style: "pop" }, sid: SID },
    { name: "task_start", path: "/", props: { attempt_id: "at2" }, sid: SID },
    { name: "task_error", path: "/", props: { job_id: "j2", reason: "backing_503", operation: "backing" }, sid: SID },
    { name: "paywall_shown", path: "/", props: { attempt_id: "at3", moment: "result", variant: "default" }, sid: SID },
  ]) await call(body);

  assert.equal(rows.length, 7);
  assert.ok(rows.every((r) => r.sid === SID), "every row keeps the visit id the page sent");

  const chain = reconstruct(rows).get(SID);
  const names = chain.map((r) => r.name);
  // Ordering: the visit's source page first, first start next, results and
  // failures in occurrence order, paywall last.
  assert.equal(names[0], "page_view");
  assert.equal(names[1], "task_start");
  assert.ok(names.indexOf("task_error") < names.indexOf("paywall_shown"));
  assert.ok(names.indexOf("task_complete") < names.indexOf("paywall_shown"));
  assert.deepEqual(names.filter((n) => n === "task_start"), ["task_start", "task_start"], "the duplicate start collapsed to the distinct attempts only");
  const source = chain[0].props;
  assert.equal(source.utm_source, "reddit", "the source rides the entrance page_view, joined by sid");
  assert.equal(chain.find((r) => r.name === "task_error").props.reason, "backing_503", "the failure reason is on the row");
  const paywall = chain.find((r) => r.name === "paywall_shown");
  assert.equal(paywall.props.variant, "default", "the paywall's variant is on the row");
});

test("two sources stay distinct visits, and a bad sid is not stored", async () => {
  const { call, rows } = fixture();
  await call({ name: "page_view", path: "/", props: { entrance: true, utm_source: "reddit" }, sid: SID });
  await call({ name: "task_start", path: "/", props: { attempt_id: "at1" }, sid: SID });
  await call({ name: "page_view", path: "/", props: { entrance: true, utm_source: "newsletter" }, sid: SID2 });
  await call({ name: "paywall_shown", path: "/", props: { moment: "result", variant: "default" }, sid: SID2 });
  await call({ name: "task_start", path: "/", props: { attempt_id: "atX" }, sid: "not-a-visit-id; DROP TABLE x" });

  const byVisit = reconstruct(rows);
  assert.equal(rows.find((r) => r.props?.attempt_id === "atX").sid, null, "a sid that is not 16 hex chars stores as null, never free text");
  assert.equal(byVisit.get(SID)[0].props.utm_source, "reddit");
  assert.equal(byVisit.get(SID2)[0].props.utm_source, "newsletter");
  assert.equal(byVisit.get(SID2).map((r) => r.name).join(">"), "page_view>paywall_shown", "each source's chain reads on its own sid");
});
