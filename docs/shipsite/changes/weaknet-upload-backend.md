# Weak-network upload — backend idempotent receive, recovery, allowance safety

Task `task_cde94c14d4404b83a60b` (P0 VoiceToSong weak-network change, backend portion).
Review-only: this is a preview change; nothing is released and no production data, order,
recording or payment configuration is touched.

## Baseline

- Pinned base `078c2d72871099f4593eca72f0857d3aa18eeb62`, the head of the repository's default
  branch at task time. It already carries `750a939` (backing first-ack lease/lookup recovery,
  poll-time restart) and the `0014` checkout-recovery work; both are preserved untouched.
- The forked `codex/music-gift-qa-1214` checkout (`3db083e`, ahead 15 / behind 13) was NOT used
  as a base; no branch was merged, rebased or reset.
- Per the hosting record the live Worker source is unverified (`36add7f4` not readable from the
  repository). This change only adds behavior on top of main; it replaces or removes no live
  feature.

## What changed

### migrations/0015_weaknet_upload.sql

- `jobs.attempt_id TEXT` plus a unique index on it. Pre-existing rows keep `NULL` and NULLs
  never collide in a unique index, so the migration is backward compatible and every existing
  flow keeps working. Apply it before the updated Worker serves traffic: the new INSERT names
  the column (wrangler deploy does not apply D1 migrations by itself).

### backend/api.mjs

1. `POST /api/generate` reads the page's `attempt_id` (random 16-hex, created before the first
   submit) before any cap or allowance is enforced against the request. When a job with that
   attempt already exists:
   - same owner (the current `vts_anon` cookie or signed-in session): the endpoint answers that
     same job — `{ job: { id, status, stage, resumed: true } }` with fresh allowance headers.
     No second job row, no second `upload_accepted`, no second allowance unit. Allowance stays
     derived from job rows, so "counted once" follows from "created once".
   - another owner: `409 attempt_conflict`. A client-passed id can never attach, move or even
     confirm another visitor's job (no privilege escalation, no cross-owner leak).
   - never received: the request simply proceeds as an ordinary first submit through all
     existing validation — the explicitly retryable path. A first request that died mid-flight
     (edge 499) created no job and recorded nothing, so no receive is fabricated for it.
2. Concurrency: the unique index decides a double submit atomically. The losing INSERT resumes
   the winner's job and deletes the audio bytes it had already staged (`deleteAudio`), so one
   received attempt keeps exactly one job, one stored take and one allowance count even when
   two requests race between the allowance check and the job creation.
3. `GET /api/generate?attempt_id=<16 hex>` — the weak-network probe. Answers the received job
   (same owner only) without any upload; `404` says nothing was received, so the page can
   re-submit once, knowingly. A probe creates, starts and counts nothing.
4. Resume and probe responses start no bridge work: the page polls `/api/generate/:id`, whose
   existing lease/restart logic (`750a939`) drives the job exactly as before.
5. `upload_accepted` is written only after the job row exists — only when the server actually
   processed the upload. A request the edge cancels before the insert records nothing.
6. Whole-song deletion (`scope=song`) also clears the job's `attempt_id`, keeping the deletion
   promise and freeing the unique key.

### backend/store.mjs

- `deleteAudio(env, key)` removes a stored object's chunk/meta rows; used by the lost-insert
  race cleanup.

## Deliberately unchanged

- Every duration / byte / MIME / security check and their refusal order (`missing_voice`,
  `bad_style`, `too_large`, duration mismatch, 400/401/402/413/429/503 bodies). Only the form
  parse moved earlier, because the attempt id travels in the multipart form; as a consequence
  the request body is now read before the `bridge_full` / site-cap / allowance refusals, whose
  codes and payloads are unchanged.
- `allowanceFor`, the `750a939` backing lease and lookup recovery, poll-time
  `restartIfNeeded`, mix recovery and the `0014` checkout recovery.
- Job identity is independent of any client-side take hash: the backend never saw or stored a
  takeHash, and resume identity is `jobs.attempt_id` bound to the owner, so the cross-version
  WAV-byte `takeHash` recovery contract stays intact (that identity work belongs to the paired
  client change).

## Out of scope here

- Client-side MP3 compression, upload phase states and retry UX
  (`components/native/VoiceToSongTool.tsx`, `lib/encode-mp3.ts`) — the paired frontend task.
- Repeatable weak-network/concurrency checks under `checks/` — the quality task; those paths
  are readable but not writable for this task, so no check files were added here. `build` and
  `gift-commerce` exercise this change only indirectly (they run the migrations and the API
  surface).
- Release, real orders, real recordings, payment configuration, sensitive logs.

---

## Cross-version recovery identity compatibility — acceptance results (task_bd496bfc736548909d67)

Follow-up acceptance for 跨版本恢复身份兼容验收, on the same review-only preview line: nothing is
released and no production order, recording, payment configuration or sensitive log is touched.
Baseline: change-branch head `22078baa4371`, which carries both halves of this change (the backend
idempotent receive documented above and the client compression/recovery work in
`components/native/VoiceToSongTool.tsx` + `lib/encode-mp3.ts`). The forked checkout (`3db083e`) and
the unreadable live Worker source (`36add7f4`) were not used; nothing live was replaced. The
backend task above added no check files; this task owns `checks/weaknet-recovery.test.mjs` and
reports its results here.

### Identity contract (read from source, then pinned by repeatable checks)

- The persisted Resume identity is unchanged from the old production build: the SHA-256 of the
  canonical PCM16 WAV bytes. `run()` computes `takeHash(voice.file)` — `voice.file` is the WAV the
  page builds with `encodeWavPcm16` — before the compression branch, and `saveJob` persists that
  WAV hash in `localStorage["voicetosong.job"].take`. The compressed `clip.mp3` is only a
  transport file: its bytes are never hashed into the identity, and no historical `take` value is
  reinterpreted. Because the identity did not change, no version bump of the saved-job format is
  needed; the transport format is distinguished per job server-side (`voice_mime`, per-job
  `voice_key`).
- Reselecting the same recording compares `takeHash(wavFile)` against the saved hash in
  `acceptFile`, and `restore()` compares the server take download against the same hash — both
  still compare canonical WAV bytes, so old-format saved jobs keep working unchanged.
- Server side, resume identity is `jobs.attempt_id` bound to the owner, independent of any
  transport hash, and each job stores the exact bytes it received, so
  `GET /api/generate/:id/audio?stem=take` serves a legacy job's WAV and an MP3 job's MP3 each
  unchanged. Honest note: for a job whose transport was MP3, that download's bytes differ from the
  saved WAV hash by design, so `restore()`'s byte-identical shortcut intentionally does not fire;
  the page then asks the visitor to reselect the recording, which the WAV hash verifies, and the
  same job is finished without a second POST. The identity never silently becomes the compressed
  file's hash.

### Checks added (isolated synthetic audio, local fixture — checks/weaknet-recovery.test.mjs)

1. Legacy WAV job → new candidate → original job finished once: a submit without `attempt_id` (the
   old build's shape) creates the job; a new attempt probe finds nothing; resume goes by the saved
   job id; the take download hashes back to the persisted WAV identity; a genuinely new attempt is
   refused with the true allowance (`used: 1`); the mix finishes the original job with one job,
   one `upload_accepted`, one `generation_succeeded`, one `task_complete`, zero paid usage —
   generation and allowance each counted once.
2. MP3-transport job beside a legacy WAV job — formats never blur: one signed-in visitor holds
   both jobs with separate ids and attempt bindings; the probe answers only its own job; a repeat
   MP3 submit resumes (`resumed: true`) with no third job, receipt or render; each take download
   returns its own exact bytes (WAV hash ≠ MP3 hash); each job finishes exactly once with exactly
   one `song_generated` record each; the MP3 job's payment return issues, verifies and
   acknowledges the full MP3 exactly once (one `mp3_downloaded`, one `export`). Refresh and
   duplicate-submit behavior are asserted in both tests.
3. 27-second upload byte target: a synthetic 27 s, 48 kHz mono PCM16 WAV (2,592,044 bytes ≈
   2.6 MB) still passes the server's real duration/byte validation unchanged, and every rung of
   the shipped mono ladder (64/80/96 kbps, real lamejs frames) holds the same clip at or under
   0.5 MB — at least 80 % smaller (arithmetic worst case at 96 kbps ≈ 324 KB, ≈ 87.5 % cut; at
   64 kbps ≈ 216 KB, ≈ 91.7 % cut) — with the encoded length within one frame of 27 s as read
   back by the server's own MP3 parser. If the encoder dependency cannot load in a given runtime,
   the check pins the same bound from the profile's worst shipped rung; the measured numbers then
   stay with the device checklist below.

`build`, `paid-download` and `mix-recovery` are unaffected: this task changed no production
module, so the required checks run as before.

### Release-blocking device checklist — iPhone Safari (待审发布阻断清单, needs owner cooperation)

A simulated viewport does not count as a real device. Until every line below passes on a physical
iPhone, this change stays review-only (待审):

- [ ] Compression capability: a >2 MB take encodes on iPhone Safari to a real MP3 (Blob type
      `audio/mpeg`, `.mp3` name), with the 64/80/96 kbps mono ladder behaving as in the checks.
- [ ] Real decode: the produced MP3 decodes on-device to the take's real length (within one frame
      of padding) before upload, matching `lib/encode-mp3.ts`'s length check.
- [ ] 5-second preview: the selected clip previews audibly before upload; no silent or stalled
      preview on iOS.
- [ ] Fallback: when encoding fails or the clip is silent, the original WAV is sent instead, the
      on-page notice appears, and the upload still completes.
- [ ] 27-second target measured on the device: upload bytes ≤ 0.5 MB and ≥ 80 % below the ≈2.6 MB
      WAV; record the actual kbps, duration and playback quality next to this document.
- [ ] Cross-version resume on the device: an unfinished WAV job started on the current production
      build resumes after the update by reselecting the same recording (WAV-hash match), legacy
      WAV jobs additionally byte-match the server take download; generation and allowance count
      once; refresh and the payment return behave as before.
