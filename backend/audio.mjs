// Generated-audio storage, backed by the site's D1 database.
//
// The Worker used to write takes and finished songs to an R2 bucket, but the
// owner's Cloudflare account has R2 disabled (error 10042 at deploy time), and
// a binding to a bucket that does not exist blocks every deploy. D1 is enabled,
// so the objects live there in 700 KB chunks under one key each, with the same
// get/put shape the R2 binding had (get(key) -> { body, size, httpMetadata,
// arrayBuffer() }, get(key, { range }) for byte ranges).
const CHUNK = 700000;

function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (value && typeof value.arrayBuffer === "function") return null; // async path
  if (typeof value === "string") return new TextEncoder().encode(value);
  return new Uint8Array(0);
}

export function audioStore(env) {
  return {
    async put(key, data, opts = {}) {
      let bytes = toBytes(data);
      if (!bytes) bytes = new Uint8Array(await data.arrayBuffer());
      const contentType = opts.httpMetadata?.contentType ?? opts.contentType ?? "audio/mpeg";
      await env.DB.prepare("DELETE FROM audio_chunks WHERE key = ?").bind(key).run();
      const chunks = Math.max(1, Math.ceil(bytes.length / CHUNK));
      for (let i = 0; i < chunks; i += 1) {
        const slice = bytes.subarray(i * CHUNK, Math.min(bytes.length, (i + 1) * CHUNK));
        await env.DB.prepare("INSERT INTO audio_chunks (key, idx, data) VALUES (?, ?, ?)")
          .bind(key, i, slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength))
          .run();
      }
      await env.DB.prepare(
        "INSERT INTO audio_meta (key, size, content_type, created_at) VALUES (?, ?, ?, ?) " +
          "ON CONFLICT(key) DO UPDATE SET size = excluded.size, content_type = excluded.content_type, created_at = excluded.created_at",
      )
        .bind(key, bytes.length, contentType, new Date().toISOString())
        .run();
      return key;
    },

    async get(key, opts = {}) {
      const meta = await env.DB.prepare("SELECT size, content_type FROM audio_meta WHERE key = ?").bind(key).first();
      if (!meta) return null;
      const size = Number(meta.size) || 0;
      const start = opts.range ? Math.max(0, Number(opts.range.offset) || 0) : 0;
      const wanted = opts.range ? Math.max(0, Number(opts.range.length) || 0) : size;
      const end = Math.min(size, start + wanted);
      const first = Math.floor(start / CHUNK);
      const last = Math.max(first, Math.floor(Math.max(start, end - 1) / CHUNK));
      const rows = await env.DB.prepare(
        "SELECT idx, data FROM audio_chunks WHERE key = ? AND idx >= ? AND idx <= ? ORDER BY idx",
      )
        .bind(key, first, last)
        .all();
      const out = new Uint8Array(Math.max(0, end - start));
      let at = 0;
      for (const row of rows.results ?? []) {
        const bytes = toBytes(row.data) ?? new Uint8Array(0);
        const rowStart = Number(row.idx) * CHUNK;
        const from = Math.max(0, start - rowStart);
        const to = Math.min(bytes.length, end - rowStart);
        if (to > from) {
          out.set(bytes.subarray(from, to), at);
          at += to - from;
        }
      }
      const body = out.subarray(0, at);
      return {
        size,
        httpMetadata: { contentType: meta.content_type || "audio/mpeg" },
        body,
        arrayBuffer: async () => body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength),
      };
    },
  };
}
