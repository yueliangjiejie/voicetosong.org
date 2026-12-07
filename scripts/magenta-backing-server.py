"""Local, authenticated Magenta Small backing trial. Binds to loopback only."""

import base64
import hmac
import json
import os
import re
import subprocess
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


TOKEN = os.environ["MAGENTA_BRIDGE_TOKEN"]
MAGENTA_HOME = Path(os.environ["MAGENTA_HOME"])
MRT = os.environ["MAGENTA_MRT_BIN"]
FFMPEG = os.environ.get("MAGENTA_FFMPEG_BIN", "/opt/homebrew/bin/ffmpeg")
STYLES = {
    "pop": "Upbeat modern pop instrumental: warm drums, bass and bright synth chords, no vocals",
    "ballad": "Slow emotional instrumental ballad: piano, warm strings and soft drums, no vocals",
    "edm": "Energetic instrumental EDM: four-on-the-floor kick, sidechained synths, no vocals",
}
JOBS = {}
LOCK = threading.Lock()
SLOT = threading.Semaphore(1)


def produce(job_id, style, seconds, source=None):
    try:
        with SLOT, tempfile.TemporaryDirectory(prefix="magenta-job-") as temp:
            root = Path(temp)
            audio = root / "source.audio"
            audio.write_bytes(base64.b64decode(source, validate=True))
            wav = root / "source.wav"
            subprocess.run([FFMPEG, "-v", "error", "-y", "-i", str(audio), "-ar", "48000", "-ac", "2", str(wav)], check=True, timeout=30)
            request = root / "request.json"
            request.write_text(json.dumps({"task_type": "cover", "caption": STYLES[style], "lyrics": "[Instrumental]", "duration": seconds, "seed": 42, "inference_steps": 8, "audio_cover_strength": 0.5}))
            subprocess.run([os.environ["ACE_SYNTH_BIN"], "--models", os.environ["ACE_MODELS"], "--src-audio", str(wav), "--request", str(request)], check=True, timeout=240, stdout=subprocess.DEVNULL)
            mp3 = root / "request0.mp3"
            data = mp3.read_bytes()
            if not data or len(data) > 14_000_000:
                raise RuntimeError("invalid_audio")
        with LOCK:
            JOBS[job_id] = ("done", data)
    except Exception:
        with LOCK:
            JOBS[job_id] = ("error", None)


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != "/v1/backing" or not hmac.compare_digest(self.headers.get("Authorization", ""), f"Bearer {TOKEN}"):
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 20_000_000:
                raise ValueError()
            request = json.loads(self.rfile.read(length))
            job_id, style, seconds = request["id"], request["style"], request["duration"]
            if not isinstance(job_id, str) or not re.fullmatch(r"[a-f0-9]{8,32}", job_id) or style not in STYLES or type(seconds) is not int or not 5 <= seconds <= 30:
                raise ValueError()
        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            self.send_error(400)
            return
        with LOCK:
            state = JOBS.get(job_id)
            if state is None:
                if len(JOBS) >= 20:
                    self.send_error(503)
                    return
                JOBS[job_id] = ("pending", (style, seconds))
                threading.Thread(target=produce, args=(job_id, style, seconds, request.get("source")), daemon=True).start()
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
