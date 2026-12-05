# Production version check — 2026-12-05

ShipSite live version is ver_0e424684-17d, release record 2026-12-05T01:06:50.207Z (09:06:50 Asia/Shanghai). Its change summary explicitly merges a4a4e51 (Change Audio Speed) and 0130bf4 (Change Audio Pitch) while preserving the preview build fix. QA for this version passed, 0 blockers and 152 warnings; warning contents have not been independently reviewed here.

All five formal-domain tool routes were read with HTTP success. Each embeds ver_0e424684-17d and has Batch exports and Audio library on this device. Speed has #speed-keep-pitch; Pitch has #effects-pitch max12 and the new “Find a comfortable key” text. Thus the latest completed core tool implementation is present; this is not evidence that subsequent local PRO additions are deployed. The plan-only f706980 commit's inclusion cannot be established from public HTML.

Codex asked ShipSite to confirm the precise source SHA and existing auth/payment readiness without modifying audio files, product pricing or production. Codex owns AudioEffectsTool/AudioLocalLibrary/SpeedLivePreview/lib/audio during PRO work. ShipSite owns final merge-preview/QA/publishing. Require explicit merged commit and preview checks; do not regenerate tools from prose.
