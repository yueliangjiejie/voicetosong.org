"""Local authenticated ACE-Step backing service. Binds to loopback only."""

import base64
import hmac
import json
import os
import re
import subprocess
import tempfile
import threading
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


TOKEN = os.environ["MAGENTA_BRIDGE_TOKEN"]
FFMPEG = os.environ.get("MAGENTA_FFMPEG_BIN", "/opt/homebrew/bin/ffmpeg")
STYLES = {
    "pop": "Upbeat modern pop instrumental: warm drums, bass and bright synth chords, no vocals",
    "ballad": "Slow emotional instrumental ballad: piano, warm strings and soft drums, no vocals",
    "edm": "Energetic instrumental EDM: four-on-the-floor kick, sidechained synths, no vocals",
}
JOBS = {}
LOCK = threading.Lock()
SLOT = threading.Semaphore(1)


def produce(job_id, style, seconds, source):
    try:
        with SLOT, tempfile.TemporaryDirectory(prefix="magenta-job-") as temp:
            root = Path(temp)
            audio = root / "source.audio"
            audio.write_bytes(source)
            wav = root / "source.wav"
            subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(audio), "-ar", "48000", "-ac", "2", str(wav)], check=True, timeout=30)
            with wave.open(str(wav), "rb") as decoded:
                actual_seconds = decoded.getnframes() / decoded.getframerate()
            if not 0 < actual_seconds <= 30 or actual_seconds > seconds:
                raise ValueError("actual_audio_duration_limit")
            request = root / "request.json"
            request.write_text(json.dumps({"task_type": "cover", "caption": STYLES[style], "lyrics": "[Instrumental]", "duration": seconds, "seed": 42, "inference_steps": 8, "audio_cover_strength": 0.5}))
            subprocess.run([os.environ["ACE_SYNTH_BIN"], "--models", os.environ["ACE_MODELS"], "--src-audio", str(wav), "--request", str(request)], check=True, timeout=240, stdout=subprocess.DEVNULL)
            mp3 = root / "request0.mp3"
            data = mp3.read_bytes()
            if not data or len(data) > 14_000_000:
                raise RuntimeError("invalid_audio")
        with LOCK:
            JOBS[job_id] = ("done", data)
    except Exception as error:
        print(f"backing job {job_id} failed: {type(error).__name__}: {str(error)[:200]}", flush=True)
        with LOCK:
            JOBS[job_id] = ("error", None)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/v1/backing" or not hmac.compare_digest(self.headers.get("Authorization", ""), f"Bearer {TOKEN}"):
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 28_500_000:
                self.send_error(413)
                return
            request = json.loads(self.rfile.read(length))
            if request == {"probe": True}:
                models = Path(os.environ["ACE_MODELS"])
                ready = (os.access(FFMPEG, os.X_OK) and os.access(os.environ["ACE_SYNTH_BIN"], os.X_OK)
                         and all((models / name).is_file() for name in (
                             "acestep-v15-turbo-Q8_0.gguf", "Qwen3-Embedding-0.6B-Q8_0.gguf", "vae-BF16.gguf")))
                self.send_response(204 if ready else 503)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                return
            job_id, style, seconds = request["id"], request["style"], request["duration"]
            source = request.get("source")
            if not isinstance(job_id, str) or not re.fullmatch(r"[a-f0-9]{8,32}", job_id) or style not in STYLES or type(seconds) is not int or not 5 <= seconds <= 30 or not isinstance(source, str) or not 0 < len(source) <= 28_000_000:
                raise ValueError()
            source = base64.b64decode(source, validate=True)
            if len(source) > 20 * 1024 * 1024:
                self.send_error(413)
                return
        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            self.send_error(400)
            return
        with LOCK:
            state = JOBS.get(job_id)
            if state is None:
                while len(JOBS) >= 20:
                    expired = next((key for key, value in JOBS.items() if value[0] != "pending"), None)
                    if expired is None:
                        self.send_error(503)
                        return
                    del JOBS[expired]
                JOBS[job_id] = ("pending", (style, seconds))
                threading.Thread(target=produce, args=(job_id, style, seconds, source), daemon=True).start()
                state = JOBS[job_id]
            elif state[0] == "pending" and state[1] != (style, seconds):
                self.send_error(409)
                return
        if state[0] == "error":
            self.send_error(503)
        elif state[0] == "pending":
            self.send_response(202)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
        else:
            data = state[1]
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)


if __name__ == "__main__":
    if len(TOKEN) < 32:
        raise SystemExit("MAGENTA_BRIDGE_TOKEN must contain at least 32 characters")
    ThreadingHTTPServer(("127.0.0.1", 8765), Handler).serve_forever()
