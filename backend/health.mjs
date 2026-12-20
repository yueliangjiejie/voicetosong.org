// Service-health log: every generation start, success and failure (with its
// reason class), every bridge/moderation wait and every provider call's
// latency is written here, so the owner's dashboard can read what happened.

const REASON_CLASSES = [
  [/busy|full|queued|202|503|rate|429/i, "upstream_busy"],
  [/timed?_?out|timeout|deadline/i, "timeout"],
  [/moderat/i, "moderation"],
  [/unauthor|401|403|forbid|api_key|not_configured|key/i, "credentials"],
  [/duration|mismatch|bad_|invalid|missing|decode|too_/i, "bad_input"],
  [/network|unreachable|connect|econn|fetch/i, "network"],
];

export function reasonClass(reason) {
  const text = String(reason ?? "");
  for (const [re, name] of REASON_CLASSES) if (re.test(text)) return name;
  return "upstream_failed";
}

export async function recordHealth(env, entry) {
  const kind = String(entry.kind ?? "unknown").slice(0, 48);
  const ok = entry.ok ? 1 : 0;
  const reason = entry.reason ? String(entry.reason).slice(0, 120) : null;
  const row = {
    ts: new Date().toISOString(),
    kind,
    ok,
    reason,
    reason_class: reason ? reasonClass(reason) : null,
    latency_ms: Number.isFinite(entry.latencyMs) ? Math.round(entry.latencyMs) : null,
    job_id: entry.jobId ? String(entry.jobId).slice(0, 32) : null,
    detail: entry.detail ? String(entry.detail).slice(0, 520) : null,
  };
  // The log line also reaches `wrangler tail` and the owner's log drain.
  console.log("service_health", JSON.stringify(row));
  try {
    await env.DB.prepare(
      "INSERT INTO service_log (ts, kind, ok, reason, latency_ms, job_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(row.ts, `${kind}:${row.reason_class ?? (ok ? "ok" : "failed")}`, ok, reason, row.latency_ms, row.job_id, row.detail)
      .run();
  } catch (err) {
    console.error("health_log_failed", err?.message ?? err);
  }
  return row;
}

export async function healthSummary(env, limit = 200) {
  const rows = await env.DB.prepare(
    "SELECT ts, kind, ok, reason, latency_ms, job_id, detail FROM service_log ORDER BY id DESC LIMIT ?",
  )
    .bind(Math.min(Math.max(Number(limit) || 200, 1), 1000))
    .all()
    .catch(() => ({ results: [] }));
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const counts = await env.DB.prepare(
    "SELECT kind, ok, COUNT(*) AS n, AVG(latency_ms) AS avg_latency_ms FROM service_log WHERE ts >= ? GROUP BY kind, ok",
  )
    .bind(since)
    .all()
    .catch(() => ({ results: [] }));
  // The same counts over the last 7 days: errors, uploads, backing waits and
  // finished tasks an owner asks about by week, not only by day.
  const week = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const weekCounts = await env.DB.prepare(
    "SELECT kind, ok, reason, COUNT(*) AS n, AVG(latency_ms) AS avg_latency_ms FROM service_log WHERE ts >= ? GROUP BY kind, ok, reason",
  )
    .bind(week)
    .all()
    .catch(() => ({ results: [] }));
  return { last_24h: counts.results ?? [], last_7d: weekCounts.results ?? [], entries: rows.results ?? [] };
}

// How long a visitor's song and take are kept when nobody deletes them.
export const RETENTION_DAYS = 30;

// A phone may return from the background after the backing is already ready.
const JOB_TIMEOUT_MS = 9 * 60 * 1000;
const MIX_TIMEOUT_MS = 15 * 60 * 1000;
export function jobExpired(job) {
  const mixing = job.stage === "awaiting_mix";
  const since = mixing ? job.step_started_at ?? job.created_at : job.created_at;
  return !(Date.parse(since) + (mixing ? MIX_TIMEOUT_MS : JOB_TIMEOUT_MS) > Date.now());
}

export async function sweepExpiredJobs(env) {
  // Retention: songs older than RETENTION_DAYS are removed with their files,
  // exactly as the privacy page says (30 days, or sooner when deleted).
  const aged = await env.DB.prepare("SELECT id, voice_key, backing_key, mix_key, song_key FROM jobs WHERE datetime(created_at) < datetime('now', ?)")
    .bind(`-${RETENTION_DAYS} days`)
    .all()
    .catch(() => ({ results: [] }));
  for (const row of aged.results ?? []) {
    const keys = [row.voice_key, row.backing_key, row.mix_key, row.song_key].filter(Boolean);
    if (keys.length) {
      const q = keys.map(() => "?").join(",");
      await env.DB.batch([
        env.DB.prepare(`DELETE FROM audio_chunks WHERE key IN (${q})`).bind(...keys),
        env.DB.prepare(`DELETE FROM audio_meta WHERE key IN (${q})`).bind(...keys),
        env.DB.prepare("DELETE FROM jobs WHERE id = ?").bind(row.id),
      ]).catch(() => {});
    } else {
      await env.DB.prepare("DELETE FROM jobs WHERE id = ?").bind(row.id).run().catch(() => {});
    }
  }
  // Jobs nobody finished inside the wall-clock deadline are closed here too,
  // even when their owner never polls again, so they stop counting as active.
  const now = Date.now();
  const expired = "status = 'working' AND ((stage = 'awaiting_mix' AND julianday(COALESCE(step_started_at, created_at)) <= julianday(?)) OR (stage != 'awaiting_mix' AND julianday(created_at) <= julianday(?)))";
  const cutoffs = [new Date(now - MIX_TIMEOUT_MS).toISOString(), new Date(now - JOB_TIMEOUT_MS).toISOString()];
  const old = await env.DB.prepare('SELECT id FROM jobs WHERE ' + expired + ' LIMIT 50')
    .bind(...cutoffs)
    .all()
    .catch(() => ({ results: [] }));
  let swept = 0;
  for (const row of old.results ?? []) {
    // The backing might have finished between selection and reclamation.
    const saved = await env.DB.prepare(
      "UPDATE jobs SET status = 'error', error = 'generation_timed_out' WHERE id = ? AND " + expired,
    ).bind(row.id, ...cutoffs).run().catch(() => null);
    if (!saved?.meta?.changes) continue;
    swept++;
    await recordHealth(env, { kind: "generation", ok: false, reason: "generation_timed_out", jobId: row.id, detail: "reclaimed" });
  }
  return swept;
}
