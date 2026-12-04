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
