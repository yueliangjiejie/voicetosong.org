# Audio workbench implementation and acceptance — 2026-12-04

## Release boundary

Local feature branch `codex/audio-workbench-pro`, based on `a3395ec`. Existing free effects stay free. New export, preset, library and batch features are free to test. No paid entitlement, account, cloud upload, public sharing, extension or production deployment is implemented by this change.

ShipSite is the sole production publisher. Merge existing source commits; do not recreate tools from descriptions or overwrite either side's entire tree. Verify the resulting Git SHA, preview version, five pages, menu, sitemap, audio tests and QA before asking the owner to approve production. One writer per shared file.

## Implemented

- Five separate tools, navigation and related-tool links. Sped Up has a live waveform, seek, original comparison, quick speeds and estimated duration; Nightcore and Slowed + Reverb have live effect controls.
- Deterministic convolution impulse; matching preview/export filter and gain settings. Pitch preview and export now use the same Signalsmith engine at rate 1 (see pitch acceptance below).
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

Change Audio Speed now uses the pinned official signalsmith-stretch 1.3.2 Web Audio runtime (MIT) for both preview and export, with an optional keepPitch field in per-tool presets. Original pitch is retained by default; tape mode uses a semitone shift of 12 × log2(rate). Runtime is self-hosted with its complete LICENSE.txt and SOURCE.txt under public/vendor/signalsmith-stretch-1.3.2. No model weights or remote processing API are involved. Older saved speed presets without keepPitch default to true. Change Audio Pitch was subsequently migrated to this engine; see pitch acceptance below.

Existing MP3 encoder @breezystack/lamejs 1.2.7 declares LGPL-3.0 (repository https://github.com/shijinyu/lamejs); package code is unmodified. Record and fulfill distribution/source/notice requirements before production acceptance. Do not confuse it with a CC BY-NC model. No model weights are used.

After repeated-use data: decide whether a subscription, one-time purchase or another model is justified. Competitor $6/month is a reference only. Future payment work requires server-validated entitlements, recovery, idempotent webhooks, expiry/refund rules; downloaded files and local audio are not deleted on expiry. Accounts, cloud library, playlists, sharing and extensions require a separate approved design.


## Change Audio Speed — implementation update

- Explicit title, independent file toolbar (name/duration/size/change), single-file drag/drop, settings left and live preview right on desktop, stacked touch layout on mobile. Slower/faster range remains 0.5×–2×.
- Default Keep the pitch switch; tape mode when off. Same pinned Signalsmith engine in real-time AudioWorklet and OfflineAudioContext export. Original at 1× uses a separate player; starting it stops the effect and vice versa.
- Live seeking, quick speeds, reset, explicit MP3/WAV output, existing trim/presets/library/batch retained. Content covers practice, speech, quality boundaries and 10-minute/30MB provisional limit. No M4A export or 200MB claim.
- `node checks/audio-speed-browser.cjs` provides production-browser PCM verification: stereo input 440/660 Hz; preserve 0.5× → 6 s near 440/660 Hz; preserve 2× → 1.5 s near 440/660 Hz; tape 0.5× → 6 s near 220/330 Hz; tape 1.5× → 2 s near 660/990 Hz. It also checks real-time position updates, original/effect mutual pause and mobile overflow.
- Blocking the runtime request was explicitly tested: preview and export show errors and no output becomes playable. Browser initialization has a 15-second timeout; there is no silent change to tape mode on failure.
- Production static build and desktop Chromium are verified; music listening, Safari and physical mobile testing remain outstanding. The simple test tones do not establish music quality or low-memory performance.
- Official package / source: https://www.npmjs.com/package/signalsmith-stretch/v/1.3.2 and https://github.com/Signalsmith-Audio/signalsmith-stretch. Exact tarball integrity is in package-lock.json. The runtime JS is unmodified.


### Speed changer final checks

- Fixed a real-time-only processor issue: the upstream inactive branch expects an input list. Use its default one input (unconnected), not zero inputs, so pause/resume does not kill playback. Offline export is not sufficient to catch this issue.
- Worklet start now waits for the schedule acknowledgement before accepting position updates, preventing stale end-of-track notifications from stopping a replay.
- Production Chrome: all four stereo PCM rate/pitch checks passed, plus changing pitch behavior during playback, pause/resume, original/effect mutual exclusion, replay after end, restoring keepPitch via preset, and mobile no-overflow.
- Initial view measured at 1365×768: upload bottom ~283px, speed slider ~409px, primary export button ~762px. At 390×844: ~292px / ~436px / ~773px. These are browser emulation measurements, not physical device acceptance.
- The runtime-request failure test reported explicit errors for both preview and export, leaving no playable result. No silent tape fallback is allowed.
- Remaining: real music listening, physical iOS/Android and Safari, larger-file performance, and ShipSite merged-preview review. No production approval is implied.

## Change Audio Pitch acceptance — 2026-12-04

- Dedicated pitch page, visible ±12-semitone slider at 0.1 increments, whole-semitone buttons and reset. Same-speed waveform preview, original comparison, file information and drag/drop. Existing WAV/MP3 exports, trim, local presets/library and batch use the new engine. No key/BPM detection claims.
- Removed the older overlap-add duration restoration. Both live and offline processing use Signalsmith Stretch 1.3.2 at rate 1 with the chosen semitone shift.
- `npm run build` passed. `checks/audio-pitch-browser.cjs` passed on the production export: stereo 440/660 Hz input shifted by −12, −2, 0, +2.1 and +12 semitones, output frequency within 3 Hz and WAV duration within one sample of 3 seconds; non-silent stereo PCM. Live updates while playing, original comparison and 390px no-overflow also passed with no browser errors.
- Evidence: system temporary directory `voicetosong-audio-check-u0puI3` (WAVs and screenshots). This is synthetic signal verification, not a real-song listening or physical mobile/Safari acceptance. Real music quality, long-track resource use and physical-device checks remain pending. Production has not been published.

## PRO workflow implementation — 2026-12-05

- Batch files capture settings and export format on selection. Each entry can load its snapshot into the editor or replace only its own snapshot with current editor settings. Retry uses that entry's snapshot; processing still uses whole tracks and does not inherit the single-file trim.
- Per-tool presets can be exported/imported as version-1 JSON without audio. Import is bounded to 32 KB, rejects other tools, unknown versions, corrupt JSON and unsupported value ranges, and creates a new non-default preset rather than replacing an existing record. Import/export does not provide cloud sync.
- Single-track start/end range sliders highlight selection on the waveform. A loop toggle repeats the selected section in native and Signalsmith previews. Source seconds control the export cut; preview scheduling is not a sample-accurate loop/crossfade guarantee.
- Processing-stage button text no longer displays fabricated 0% for decode/render; only MP3 encoding uses a percentage.
- Production build passed. Unit tests `audio-preset.test.mjs` and `audio-export.test.mjs` passed. Production browser `audio-pro-workflow.cjs` passed real WAV frequency/duration checks for separate batch speeds 0.5/2 (6s/1.5s at preserved 440/660 Hz), selected export, worklet loop, preset JSON export/import and wrong-tool rejection, mobile no-overflow and no console exceptions. Evidence: temporary directory `voicetosong-audio-check-2z775n`.
- Existing browser smoke (WAV/MP3 320/preset/library/reload/batch) passed in `voicetosong-audio-check-RFIqLa`; Pitch five-shift output checks and live control passed in `voicetosong-audio-check-gHOVM0`. An initial Pitch run timed out waiting for hydration; isolated retry passed. No claim of physical-mobile or real-music listening acceptance.
- Advanced features remain free to test. No payment product, PRO entitlement, checkout enablement or price change was made. Backend currently uses the AI-song plan entitlement model; its cancellation immediately downgrades and its billing portal is unconfigured. It must not be used as-is for Audio Tools PRO. Needs separate product entitlement, verified provider protocol, paid-through cancellation, replay/idempotency/ordering and real sandbox/production payment verification.

## Unified PRO access/payment foundation — 2026-12-05

Implemented by Codex: separate Audio Tools PRO event ledger and checkout correlation migration; official Waffo SDK 0.29.0 authenticated checkout, environment-specific RSA webhook verification, same-origin billing actions, paid-through/expiry/refund reducer, billing portal and five-page shared access UI. Existing AI-song entitlements remain untouched. See `docs/audio-pro-payment-integration.md` for configuration, verified cases and remaining real-payment gates. Free preview is explicit in shared policy; checkout is hard-closed until a reviewed code/config change. Neither this foundation nor local RSA/SQLite tests prove merchant sandbox success or production readiness.
