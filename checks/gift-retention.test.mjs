// Local only. Runs the real scheduled() gift cleanup against an in-memory
// node:sqlite database built from the repo's migrations in filename order
// (0001-0011), so 0011_music_gifts.sql always lands after
// 0010_fulfillment.sql. Nothing here touches wrangler or any remote D1: both
// env.preview.DB and env.production.DB point at the shared production
// database (999d5a77-...) until the owner can create a preview database,
// exactly the risk worker.mjs now guards against, so this regression stays
// entirely on a simulated :memory: database.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker.mjs";

const DAY = 86400000;
const b64 = (s) => Buffer.from(s).toString("base64");
const iso = (t) => new Date(t).toISOString();

// D1-shaped facade over node:sqlite covering the calls scheduled() and the
// song sweep make (prepare -> [bind] -> run/all/first/raw, batch, exec).
function d1(db) {
  const wrap = (statement, args) => ({
    run: async () => ({ meta: { changes: statement.run(...args).changes } }),
    all: async () => ({ results: statement.all(...args) }),
    first: async () => statement.get(...args) ?? null,
    raw: async () => statement.all(...args),
  });
  return {
    prepare: (sql) => ({
      bind: (...args) => wrap(db.prepare(sql), args),
      run: async () => wrap(db.prepare(sql), []).run(),
      all: async () => wrap(db.prepare(sql), []).all(),
      first: async () => wrap(db.prepare(sql), []).first(),
    }),
    exec: (sql) => db.exec(sql),
    batch: async (statements) => { for (const s of statements) await s.run(); },
  };
}

// Fresh :memory: database with every migration applied in filename order.
function openMigratedDb() {
  const db = new DatabaseSync(":memory:");
  // Production D1 enforces foreign keys; the pragma is what makes the
  // gift_files ON DELETE CASCADE fire here too.
  db.exec("PRAGMA foreign_keys = ON");
  assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  const migrations = readdirSync("migrations").filter((name) => name.endsWith(".sql")).sort();
  assert.ok(migrations.includes("0010_fulfillment.sql"), "0010_fulfillment.sql is missing");
  assert.ok(migrations.includes("0011_music_gifts.sql"), "0011_music_gifts.sql is missing");
  assert.ok(migrations.indexOf("0010_fulfillment.sql") < migrations.indexOf("0011_music_gifts.sql"),
    "0010_fulfillment.sql must apply before 0011_music_gifts.sql");
  for (const name of migrations) db.exec(readFileSync("migrations/" + name, "utf8"));
  return db;
}

// The 0010 fulfillment rows the gift cleanup must never touch, plus two paid
// gifts: one past its expires window holding a stored file, one still inside
// its 30-day window.
function seed(db) {
  const t0 = Date.now();
  const ledger = db.prepare(
    "INSERT INTO fulfillment_ledger(id,sub,order_id,tier_id,plan,entitlement_key,entitlement_label,quantity,period,cost_estimate_usd,target_date,status,used_count,last_used_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)"
  );
  ledger.run("ful_pending", "alice", "ord_keep", "creator", "creator", "songs_per_month", "Songs per month", 60, "2026-12", 0, "2026-12-31", "pending", 0, null, iso(t0), iso(t0));
  ledger.run("ful_used", "alice", "ord_keep2", "creator", "creator", "downloads_per_month", "MP3 downloads", 60, "2026-12", 0.4, "2026-12-31", "used", 3, iso(t0 - 3600000), iso(t0 - 7200000), iso(t0 - 3600000));
  const gift = db.prepare("INSERT INTO music_gifts(id,owner,product,state,order_id,token,details,created,expires) VALUES(?,?,?,?,?,?,?,?,?)");
  gift.run("gift_expired", "alice", "PROD_gift", "paid", "ord_expired", "e".repeat(48), JSON.stringify({ to: "Mom" }), t0 - DAY, t0 - 1000);
  gift.run("gift_live", "alice", "PROD_gift", "paid", "ord_live", "c".repeat(48), JSON.stringify({ to: "Mom" }), t0 - DAY, t0 + 30 * DAY);
  const file = db.prepare("INSERT INTO gift_files(gift,part,chunk,bytes) VALUES(?,?,?,?)");
  file.run("gift_expired", 0, 0, b64("expired song bytes"));
  file.run("gift_live", 0, 0, b64("live song bytes"));
}

const snapshot = (db) => ({
  gifts: db.prepare("SELECT * FROM music_gifts ORDER BY id").all(),
  files: db.prepare("SELECT * FROM gift_files ORDER BY gift,part,chunk").all(),
  ledger: db.prepare("SELECT * FROM fulfillment_ledger ORDER BY id").all(),
});

// Drive worker.mjs's scheduled() the way the platform cron would, collecting
// the waitUntil work so it finishes before the assertions run.
async function runCron(environment, db) {
  const waits = [];
  await worker.scheduled({}, { SHIPSITE_ENVIRONMENT: environment, DB: d1(db) }, { waitUntil: (p) => waits.push(Promise.resolve(p)) });
  await Promise.all(waits);
}

test("migrations apply in filename order and leave the 0011 gift schema in place", () => {
  const db = openMigratedDb();
  const names = db.prepare("SELECT name FROM sqlite_master ORDER BY name").all().map((row) => row.name);
  for (const name of ["fulfillment_ledger", "music_gifts", "gift_files", "gifts_by_owner", "gifts_expiry"]) {
    assert.ok(names.includes(name), name + " is missing after the ordered migrations");
  }
});

test("preview cron deletes nothing: gifts, files and fulfillment data all survive", async () => {
  const db = openMigratedDb();
  seed(db);
  const before = snapshot(db);
  const changes = db.prepare("SELECT total_changes() AS n").get().n;
  await runCron("preview", db);
  assert.equal(db.prepare("SELECT total_changes() AS n").get().n, changes);
  assert.deepEqual(snapshot(db), before);
});

test("production cron deletes only the expired gift, cascades its files, keeps the live one", async () => {
  const db = openMigratedDb();
  seed(db);
  const ledgerBefore = snapshot(db).ledger;
  await runCron("production", db);
  assert.deepEqual(snapshot(db).ledger, ledgerBefore);
  assert.deepEqual(db.prepare("SELECT id FROM music_gifts ORDER BY id").all().map(row => row.id), ["gift_live"]);
  assert.deepEqual(db.prepare("SELECT gift FROM gift_files ORDER BY gift").all().map(row => row.gift), ["gift_live"]);
  assert.equal(db.prepare("SELECT token FROM music_gifts WHERE id='gift_live'").get().token, "c".repeat(48));
});
