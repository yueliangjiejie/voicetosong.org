# Audio workbench implementation and acceptance — 2026-12-04

## Release boundary

Local feature branch `codex/audio-workbench-pro`, based on `a3395ec`. Existing free effects stay free. New export, preset, library and batch features are free to test. No paid entitlement, account, cloud upload, public sharing, extension or production deployment is implemented by this change.

ShipSite is the sole production publisher. Merge existing source commits; do not recreate tools from descriptions or overwrite either side's entire tree. Verify the resulting Git SHA, preview version, five pages, menu, sitemap, audio tests and QA before asking the owner to approve production. One writer per shared file.

## Implemented

- Five separate tools, navigation and related-tool links. Sped Up has a live waveform, seek, original comparison, quick speeds and estimated duration; Nightcore and Slowed + Reverb have live effect controls.
- Deterministic convolution impulse; matching preview/export filter and gain settings. Pitch duration-restoration remains explicitly experimental; its live preview does not restore duration.
- Real stage labels for decode/render; sample-based progress only for MP3 encoding. Worker encoding is terminated on cancel. Non-interruptible browser decode/render is allowed to finish but aborted output is discarded; no immediate resource-release promise.
- MP3 128/320 kbps and PCM 16-bit WAV; WAV uses the decoded processing sample rate, which can differ from the input sample rate because of browser decoding. No source-quality restoration claims.
- Single-track trim uses original-source seconds before applying effects. Zero end means full track. Preview respects the range via media controls; export cuts at sample boundaries. HTML media preview boundary stopping is not sample accurate.
- Named per-tool presets: save/apply/rename/delete/default and built-in reset. No trim, files or playback state in presets.
- IndexedDB stores only explicitly saved finished Blob + settings + metadata. Replay, download, delete, clear and origin-storage estimate; failed save preserves current download. Clearing browser data loses local storage; no cross-device claim.
- Batch up to ten unique-named files, one at a time, whole tracks with current settings/format, per-file errors, retry, cancel and individual/ZIP downloads. ZIP adds an index to prevent equal output names overwriting each other. ZIP building needs extra memory.
- Plausible external script uses next/script afterInteractive rather than a raw executable script in the React-rendered body.

## Verification evidence

`npm run build`: successful production static export, 25 pages. Worker code included in production chunks. `npx tsc --noEmit` and `git diff --check`: passed at verification time.

`node --test checks/audio-export.test.mjs`: stereo PCM interleaving, clamp, RIFF/WAV fields, mono silence and sample rate passed.

Real isolated Chrome CDP checks passed on local dev and production static export:

- 3-second stereo 440 Hz fixture trimmed to [0.5, 2.5], accelerated to 125%: WAV duration exactly 1.6 s, measured frequency approximately 550.6 Hz.
- MP3 320 export: ffprobe confirms 320000 bit/s and 1.632 s including encoder padding.
- Nightcore WAV 2.4 s; Slowed + Reverb 5.95 s (= 3 / 0.8 + 2.2); speed 3 s; experimental pitch with +3 semitones preserves 3 s duration. Pitch subjective quality is NOT thereby verified.
- IndexedDB preset and finished audio save, persistence after reload; two-file sequential batch export; ZIP inspected to contain two valid WAVs; simulated blocked-storage error reported; no browser exceptions.
- Cancel during active MP3 encoding produces no stale result, invalid trim is blocked.
- 390 × 844 responsive layout has no horizontal overflow; upload bottom ~370px, primary export button bottom ~771px on initial Sped Up page. This is desktop device emulation, NOT real-phone acceptance.

Reproducible browser smoke: serve built `dist` on 127.0.0.1:3000, start isolated Chrome with --remote-debugging-port=9236 and --autoplay-policy=no-user-gesture-required, then `node checks/audio-browser.cjs` (Node 22). It writes evidence in a fresh system temporary directory.

## Not yet accepted / next gates

- User-authorized real songs: listen to transients, vocals, stereo image, clipping and preview/export consistency. Public-domain speech alone does not establish music quality.
- Actual iPhone Safari, Android Chrome and desktop Safari. No physical-device access in this run.
- Full 10-minute/near-30MB performance and storage-quota failure tests remain pending. Current limits are provisional and UI must not claim universal performance. ZIP may fail on low-memory devices; individual downloads remain available.
- Browser native preview and offline rendering cannot promise bit-identical compressed playback. Reverb tails and trim boundaries need listening validation.
- Analytics script console navigation regression and actual reporting verification still needed; HTTP 200 is not proof of analytics delivery.
- ShipSite merge/preview/QA and owner production approval.

## Later phases

No new pitch/time-stretch dependency has been added. Research candidate SoundTouchJS has materially different APIs/licenses across versions; pin and inspect the actual package before adoption. A search result or upstream landing page is not a completed license audit. Existing overlap-add pitch restoration remains experimental. Algorithm replacement requires commercial-use-compatible licensing, source/notice obligations review, CPU/memory tests, and music listening tests before professional claims.

Existing MP3 encoder @breezystack/lamejs 1.2.7 declares LGPL-3.0 (repository https://github.com/shijinyu/lamejs); package code is unmodified. Record and fulfill distribution/source/notice requirements before production acceptance. Do not confuse it with a CC BY-NC model. No model weights are used.

After repeated-use data: decide whether a subscription, one-time purchase or another model is justified. Competitor $6/month is a reference only. Future payment work requires server-validated entitlements, recovery, idempotent webhooks, expiry/refund rules; downloaded files and local audio are not deleted on expiry. Accounts, cloud library, playlists, sharing and extensions require a separate approved design.
