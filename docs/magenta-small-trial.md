# Magenta RealTime 2 Small backing trial

The Mac mini ran `magenta-rt==2.0.3` with `mlx==0.31.1` and `mlx-metal==0.31.1`. A six-second pop request through `scripts/magenta-backing-server.py` returned a six-second, 48 kHz stereo MP3. MLX 0.32.5 could not import the published `.mlxfn` model (`Invalid string size`). The model and shared resources occupied about 1.7 GB; the isolated Python environment occupied about 0.9 GB.

The bridge binds to `127.0.0.1:8765`, requires a random bearer token, accepts only the three site styles and 5–30 second jobs, and returns 202 until the generated MP3 exists. It has a one-generation semaphore and a 20-job trial cap. It is a local experiment, not a production service: its jobs are in memory and are lost on restart. Never commit the token or expose the loopback port directly.

The Worker uses the bridge only when both `MAGENTA_BACKING_URL` and `MAGENTA_BRIDGE_TOKEN` are configured and the requested backing is at most 30 seconds. Longer backing tracks still use Musicfy. If neither provider is configured, the generation API remains unavailable. The existing audio moderation gate still decides whether the backing can be served. No fallback releases unreviewed audio.

To enable this online, first provide a durable, access-controlled HTTPS connection to the Mac mini; configure the matching Worker secret names in the intended environment; confirm the audio moderation service actually works with real generated audio; then run a full browser song-generation test and verify the moderation record and output before enabling production traffic. The current local test proves only short instrumental generation and authenticated MP3 delivery. It does not prove that Magenta sings in the user's own voice.
