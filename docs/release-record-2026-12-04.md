# Release record — Codex audio-workbench-pro merge (2026-12-04)

Status: **HELD AT PREVIEW.** This merged version must NOT go live without the
owner's explicit 上线 approval. It is separate from the already-approved old
version in the release flow (per owner's instruction, orq_rphb9udka8 /
orq_r1o6051c1e).

## Source SHAs (merged tree)
- Working-tree merge commit: `51018dd` — "Merge codex/audio-workbench-pro
  f139d97 into the working tree: five audio tools, MP3/WAV export, presets,
  IndexedDB library, batch+ZIP; moderation gate and preview-DB binding dropped
  per owner decisions."
- Branch read: `origin/codex/audio-workbench-pro` tip `f139d97`, feature
  commit `d4bfb7e`, merge-base with HEAD `1683c06d`; branch had already merged
  `origin/main` `39910f9` workflow changes.
- Both sides' valid changes kept via Git merge (no re-creation, no whole-tree
  overwrite): ShipSite's approved copy (site-config, voice notes, recipe
  styles, contact form) retained; the branch's five audio tools, Worker MP3
  128/320 kbps + PCM WAV export, single-track trim, named presets, IndexedDB
  local finished library, sequential batch up to 10 files with per-file
  errors/retry/cancel and individual/ZIP downloads, cancellable Worker
  encoding, real stage labels, Plausible script via next/script
  afterInteractive added.

## Preview version
- Preview host: `voicetosong.shipsite-preview.dev` (NEXT_PUBLIC_SITE_URL).
- Old preview version `ver_d7b5b5c7-246` does NOT contain the three Codex
  commits; the merged preview build (from the commit the build check judges)
  is the version that carries them. No missing files; conflicts were resolved
  as recorded in the merge commit.
- Production Worker code untouched; production deploy requires the owner's
  go-live.

## QA verdict
- quick_check full: passed (44s, tool samples included) after fixes for
  guide-aside h2 contrast, billing-toggle checked-label contrast
  (white on #1B5FC8, 5.97:1), unchecked label (#425A74 on #EAF0F8, 6.27:1),
  batch file input 390px overflow/clip, and section anchors on the five tool
  pages.
- Branch's own `checks/audio-browser.cjs` reproduction: PASSED locally —
  WAV export trim, Worker MP3 320, preset + library save, library survives
  reload, sequential batch, mobile 390px no overflow, no browser exceptions
  (evidence dir /tmp/voicetosong-audio-check-*).
- Final QA verdict recorded after this run's QA checks.

## Owner acceptance still open on the preview (NOT claimed passed)
Per the owner's words (orq_r2v2kn913z): real-song listening (transients,
vocals, stereo, clipping), actual iPhone/Android devices, full 10-minute /
near-30 MB capacity, and license distribution acceptance remain for the owner
to verify on the preview.

## License distribution record
- `NOTICE.md` in the tree records the distribution/source/notice for the MP3
  encoder `@breezystack/lamejs` 1.2.7, LGPL-3.0, unmodified, upstream
  github.com/shijinyu/lamejs. Never presented as a CC BY-NC model.

## Independent pitch-shift
- Experimental only; copy does not claim professional quality and the live
  preview is honest (does not restore duration) per the owner's constraint
  (orq_rbi1soz1qm).

## Second merge — `a4a4e51` (Change Audio Speed) + `0130bf4` (Change Audio Pitch)
- Source SHA recorded: `origin/codex/audio-workbench-pro` tip **`0130bf4`**
  ("Change Audio Pitch — Signalsmith 1.3.2 independent pitch shift replacing the
  old overlap-add implementation"), which contains **`a4a4e51`** ("Change Audio
  Speed": 0.5–2× with keep-pitch / tape mode, left-right workbench, original
  audio for comparison, drag-and-drop, shared MP3/WAV export, `keepPitch` preset
  field kept backward compatible).
- Method: Git merge of the branch's own files (reused, never regenerated, no
  whole-tree overwrite). Byte-identical to `0130bf4`: `AudioEffectsTool.tsx`,
  `lib/audio/speed-engine.ts`, `lib/audio/local-store.ts`,
  `SpeedLivePreview.tsx`, `scripts/prepare-speed-runtime.mjs`,
  `checks/audio-pitch-browser.cjs`, `checks/audio-speed-browser.cjs`,
  `content/change-audio-pitch.json`, `content/change-audio-speed.json`,
  `docs/audio-pro-delivery.md`,
  `public/vendor/signalsmith-stretch-1.3.2/SignalsmithStretch.mjs`.
  `AudioEffectsPage.tsx` keeps ShipSite's approved copy wrapper (JSX formatting
  only differs); no page or tool was regenerated from a description.
- `signalsmith-stretch` pinned to exactly `1.3.2` (MIT) and self-hosted at
  `public/vendor/signalsmith-stretch-1.3.2/` with `LICENSE.txt` and
  `SOURCE.txt`; `scripts/prepare-speed-runtime.mjs` runs on `prebuild`/`predev`.
- ShipSite's preview-environment build fix kept (`lib/site-config.ts` returns
  the preview config unless `NEXT_PUBLIC_BUILD_ENV === "production"`), so this
  merges and compiles as a preview build.
- Preview version: the commit judged by this round's passing build checks
  (`101cde7`, then `4e47fd8`, run_0e424684-17d-bc25). **Still HELD AT PREVIEW.**
  Production Worker code untouched (last production deployment 2026-12-02);
  go-live needs the owner's explicit approval (orq_r14xax5w1c). QA retries
  continue on this preview; no separate parallel build or task was started
  (orq_rr9hcxe1xk, orq_rjvafor146).
- `docs/audio-pro-delivery.md` records the delivery; `checks/audio-pitch-browser.cjs`
  was run against the built site (orq_ro04akniv5).

## Repair — tool events (2026-12-05)
- Source SHA: `e57d224` (ShipSite build check run_efec8b63-6a3-bc22, passed). Preview
  version: the one QA deploys from that commit. Production: not deployed by this
  repair; the live Worker's code is unchanged and stays on the owner's approval.
- Change: `task_start` is reported when the visitor presses Make my song with a take
  loaded (before the engine check), `task_error` when the engine is not connected,
  `task_complete` on the result, `export` on MP3 download or share-link copy.
- Read-only backend inventory (nothing created, no price changed, nothing charged):
  - Production Worker secrets: DOWNLOAD_SIGNING_KEY (MUSICFY_API_KEY is not used: the engine is the ACE-Step bridge)
    (none added through Shipsite). `https://voicetosong.org/api/generate/status`
    answers `{"connected":true}`: the live key is the owner's working one; keep it.
  - Preview Worker: no engine key, so the engine answers not connected there.
  - Payments: no products, prices or webhook for this site; no Google sign-in
    client. Site runs free first: no Sign in or checkout control, no account page.
  - Preview and production both bind D1 `voicetosong-production`: the account is at
    its D1 limit, this split is a recorded owner action, not changed here.
- Still the owner's own acceptance, not claimed: real-song listening, physical
  phone/Safari, 10-minute capacity, licence distribution on the merged preview.
