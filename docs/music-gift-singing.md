# Story songs

The Music Gift editor accepts a free memory or a guided sequence. Drafting is deterministic and local. The chosen line is preserved in the suggested text. Users can edit before rendering. ACE-Step may skip words, so listen to the full take, try the second arrangement or record the dedication in your own voice. Automatic cues are estimates. The editor can save a complete set of manual cues.

## Operating the service

- The Worker needs the existing authenticated ACE-Step bridge and GIFT_SINGING_ENABLED=true. Update scripts/magenta-backing-server.py on the bridge before enabling the Worker. The authenticated /v1/gift-song and /v1/backing routes share one GPU slot. The machine and tunnel must stay awake and connected. A renderer outage does not prevent recording over a preset.
- The vocal endpoint accepts short English or Mandarin lyrics, one of four arrangements and one of two takes. Requests use a random draft nonce. The bridge holds up to two pending vocal jobs and 20 recent results. It limits new vocal renders per daily network hash to six per rolling hour. These guards are separate from voice conversion allowances. IP changes and a bridge restart can reset them.
- The bridge renders to temporary storage, deletes it on completion, and releases cached audio after 15 minutes. Sending an MP3 and optional photos for a free link uses the existing gift storage and deletion rules. A link can be forwarded. Revoking it cannot recall downloaded copies. This version has input and file checks, no third-party audio moderation. Do not describe the result as reviewed.
- Set GIFT_SINGING_ENABLED=false to disable new AI takes independently of checkout. Keep GIFT_CHECKOUT_ENABLED unchanged. No new migration or payment product is needed.

## Local verification

Run npm test and npm run build. On the configured Mac run node scripts/gift-studio.mjs. The studio uses loopback ports 8791 and 8767 with a temporary credential, the installed ACE-Step binary and models, and an in-memory SQLite database. Open http://127.0.0.1:8791/music-gift/. Links from this server work only on this Mac until shutdown or expiry. Download the HTML for a portable copy.

With Playwright available, run node checks/gift-song-browser.cjs in a second terminal. It performs a real local render and uses simulated microphone input for the spoken ending. The separate checks/gift-commerce-browser.cjs covers the existing checkout fixture and share path. Neither sends a payment. For a live smoke test use original, non-sensitive lyrics, check playback in a second session and revoke the test link.
