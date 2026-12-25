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
