"""Local authenticated ACE-Step backing and gift vocal service. Binds to loopback only."""

import base64
import hmac
from difflib import SequenceMatcher
import json
import os
import re
import subprocess
import time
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


GIFT_STYLES = {
    "warm": "rhythmic acoustic guitar strumming, warm pop drums and piano",
    "quiet": "gentle piano ballad with warm strings",
    "bright": "bright guitar pop with handclaps and lively drums",
    "retro": "vintage soul with electric piano and mellow bass",
}
GIFTS = {}
GIFT_STARTS = {}


def check_lines(root, lines, language):
    """Estimate missing lines locally. Never return a transcript or block a finished song."""
    model = Path.home()/".local/share/voicetosong-magenta/ggml-small-q5_1.bin"
    if not model.is_file():
        return None
    try:
        wav = str(root/"check.wav")
        subprocess.run([FFMPEG,"-v","error","-y","-i",str(root/"request0.mp3"),"-ar","16000","-ac","1",wav],
                       timeout=10, check=True, stderr=subprocess.DEVNULL)
        subprocess.run(["/opt/homebrew/bin/whisper-cli","-ng","-t","4","-m",str(model),"-f",wav,
                        "-l",language,"-oj","-of",str(root/"heard")], timeout=40, check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        parts = json.loads((root/"heard.json").read_text())["transcription"]
        def clean(text):
            return re.sub(r"[^a-z0-9一-鿿]", "", text.lower())
        heard = "".join(p["text"] for p in parts)
        expected = "\n".join(lines)
        if language == "zh":
            text = subprocess.run(["/opt/homebrew/opt/icu4c/bin/uconv","-x","Traditional-Simplified"],
                                  input=expected+"\n"+heard, text=True, capture_output=True, check=True, timeout=5).stdout
            expected, heard = text.rsplit("\n",1)
        aligned = SequenceMatcher(None,clean(expected),clean(heard),autojunk=False)
        hits = {a+j for a,_,size in aligned.get_matching_blocks() for j in range(size)}
        offset, weak = 0, []
        for index,line in enumerate(expected.splitlines()):
            end = offset + len(clean(line))
            # A single missing word in the closing dedication deserves a listen.
            threshold = 1 if index==len(lines)-1 else .74
            if len(hits.intersection(range(offset,end))) < (end-offset)*threshold:
                weak.append(index+1)
            offset = end
        return weak
    except Exception as error:
        print("Vocal check unavailable:",type(error).__name__,flush=True)
        return None


def render_take(root,spec,lines,language):
    (root / "request0.mp3").unlink(missing_ok=True)
    request = root / "request.json"
    request.write_text(json.dumps(spec,ensure_ascii=False))
    subprocess.run([os.environ["ACE_SYNTH_BIN"], "--models", os.environ["ACE_MODELS"],
                    "--request", str(request)], check=True, timeout=240,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    # Shorten dead air at the end only. Preserve pauses inside the song.
    data = subprocess.run([FFMPEG, "-v", "error", "-i", str(root / "request0.mp3"),
                           "-af", "areverse,silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.25,areverse",
                           "-b:a", "160k", "-f", "mp3", "-"], check=True, timeout=30, stdout=subprocess.PIPE).stdout
    if not 100000 < len(data) < 10000000:
        raise ValueError()
    weak = check_lines(root,lines,language)
    return data,weak


def join_sections(root,opening,ending,lines,bpm):
    # Align the two same-seed arrangements at eight bars, crossfading for half a second.
    beat = 60 / bpm
    cut = 32 * beat + .45
    (root/"opening.mp3").write_bytes(opening)
    (root/"ending.mp3").write_bytes(ending)
    mix = (f"[0:a]atrim=end={cut+.25},asetpts=PTS-STARTPTS[a];"
           f"[1:a]atrim=start={cut-.25},asetpts=PTS-STARTPTS[b];"
           "[a][b]acrossfade=d=0.5:c1=tri:c2=tri")
    data = subprocess.run([FFMPEG,"-v","error","-i",str(root/"opening.mp3"),"-i",str(root/"ending.mp3"),
                           "-filter_complex",mix,"-b:a","160k","-f","mp3","-"],
                          check=True,timeout=30,stdout=subprocess.PIPE).stdout
    if not 100000 < len(data) < 10000000:
        raise ValueError()
    (root/"request0.mp3").write_bytes(data)
    return data,check_lines(root,lines,"zh")


def sing(job_id, style, lyrics, version):
    try:
        language = "zh" if re.search(r"[一-鿿]", lyrics) else "en"
        voice = "Mandarin" if language == "zh" else "English"
        lines = [line.strip() for line in lyrics.splitlines() if line.strip()]
        split = lyrics.strip().split("\n\n", 1)
        if len(split) == 1 and len(lines) > 2:
            middle = (len(lines) + 1) // 2
            split = ["\n".join(lines[:middle]), "\n".join(lines[middle:])]
        text = "[Intro]\n\n[Verse]\n" + "\n\n[Chorus]\n".join(split)
        performance = "soft male tenor, intimate acoustic session" if version else "clear female lead vocalist, bright studio recording"
        spec = {
            "task_type": "text2music", "lyrics": text, "vocal_language": language,
            "caption": f"{voice} pop, {performance}, clear diction, short intro, catchy melody, {GIFT_STYLES[style]}, upbeat, vocals throughout, intimate clean mix",
            "duration": min(68,max(44,6*len(lines)+4, int(len(re.findall(r"[一-鿿]|[a-zA-Z]+",lyrics))*.7))), "seed": 222 if not version else 251,
            "inference_steps": 8, "bpm": 96 if version else 106,
        }
        with SLOT, tempfile.TemporaryDirectory(prefix="gift-song-") as temp:
            root = Path(temp)
            data,weak = render_take(root,spec,lines,language)
            if weak:
                def rank(missing):
                    # Favor the dedication, then the chorus, when omissions are tied.
                    return len(missing), len(lines) in missing, sum(i>len(lines)//2 for i in missing)

                spec["seed"] = 113 if not version else 347
                spec["lyrics"] = text.removeprefix("[Intro]\n\n")
                spec["duration"] = max(42,spec["duration"]-4)
                if language=="zh" and not version:
                    # Compare against the shorter verse-first Mandarin arrangement.
                    spec.update(seed=222,duration=48 if len(lines)<=8 else 60,
                                caption=f"Mandarin pop, clear female lead vocalist, catchy melody, {GIFT_STYLES[style]}, upbeat, vocals throughout, intimate clean mix")
                try:
                    retry,missing = render_take(root,spec,lines,language)
                    if missing is not None and rank(missing)<rank(weak):
                        data,weak = retry,missing
                except Exception as error:
                    print("Second pass unavailable:",type(error).__name__,flush=True)
                if language=="zh" and weak and (len(lines) in weak or len(weak)*2>=len(lines)) and len(lines)<=10:
                    # Give a missed final line another musical phrase. Score only the original text.
                    repair = (not version and 6<=len(lines)<=8 and len(split)==2
                              and len(split[0].splitlines())==4 and sum(i<=4 for i in weak)>=3)
                    if repair:
                        verse,chorus = split
                        spec["lyrics"] = "[Verse]\n"+"\n\n[Chorus]\n".join(
                            part.replace("\n","，\n")+"。" for part in split)
                    else:
                        spec["duration"]=min(60,max(44,5*len(lines)+6))
                    if len(lines)==1 or lines[-1]!=lines[-2]:
                        spec["lyrics"]+="\n"+lines[-1]
                    try:
                        retry,missing=render_take(root,spec,lines,language)
                        if missing is not None and rank(missing)<rank(weak):
                            data,weak=retry,missing
                        # Try a separate verse only if the last line survived but the opening did not.
                        if (repair and missing is not None and len(lines) not in missing
                                and sum(i<=4 for i in weak)>=3 and sum(i<=4 for i in missing)>=3):
                            spec["lyrics"] = f"[Verse]\n{verse}\n\n[Verse 2]\n{verse}\n\n[Chorus]\n{chorus}"
                            opening,gaps = render_take(root,spec,lines,language)
                            if gaps is not None and sum(i<=4 for i in gaps)<=1:
                                mixed,gaps = join_sections(root,opening,retry,lines,spec["bpm"])
                                if gaps is not None and len(lines) not in gaps and len(gaps)<len(weak):
                                    data,weak=mixed,gaps
                    except Exception as error:
                        print("Chorus pass unavailable:",type(error).__name__,flush=True)
        result = ("done",(data,weak))
    except Exception as error:
        print("Gift vocal render failed:", type(error).__name__, flush=True)
        result = ("error",None)
    with LOCK:
        GIFTS[job_id] = (*result,time.monotonic())
    def expire():
        with LOCK:
            if job_id in GIFTS and time.monotonic()-GIFTS[job_id][2]>=900:
                del GIFTS[job_id]
    timer = threading.Timer(900,expire)
    timer.daemon = True
    timer.start()


def gift_request(handler, request):
    if not isinstance(request, dict):
        return handler.send_error(400)
    job, style, lyrics, version, bucket = (request.get(k) for k in ("id","style","lyrics","version","bucket"))
    if (not isinstance(job,str) or not re.fullmatch("[0-9a-f]{32}",job)
            or not isinstance(style,str) or style not in GIFT_STYLES or version not in (0,1)
            or not isinstance(lyrics,str) or not 0 < len(lyrics.strip()) <= 480 or "[" in lyrics or "]" in lyrics
            or not isinstance(bucket,str) or not re.fullmatch("[0-9a-f]{64}",bucket)):
        return handler.send_error(400)
    now = time.monotonic()
    with LOCK:
        for key, (state, _, created) in list(GIFTS.items()):
            if state != "pending" and now-created > (20 if state=="error" else 900):
                del GIFTS[key]
        for key, starts in list(GIFT_STARTS.items()):
            if now-starts[-1] > 3600:
                del GIFT_STARTS[key]
        if job not in GIFTS:
            starts = [t for t in GIFT_STARTS.get(bucket,[]) if now-t<3600]
            if len(starts)>=6 or len(GIFTS)>=20 or sum(v[0]=="pending" for v in GIFTS.values())>=2:
                return handler.send_error(429)
            GIFT_STARTS[bucket] = starts + [now]
            GIFTS[job] = ("pending",None,now)
            threading.Thread(target=sing,args=(job,style,lyrics,version),daemon=True).start()
        state,data,_ = GIFTS[job]
    handler.send_response({"pending":202,"error":503,"done":200}[state])
    handler.send_header("Cache-Control","no-store")
    if data:
        data,weak = data
        if weak is not None:
            handler.send_header("X-Gift-Check",json.dumps(weak))
        handler.send_header("Content-Type","audio/mpeg")
        handler.send_header("Content-Length",str(len(data)))
    handler.end_headers()
    if data:
        handler.wfile.write(data)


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
        if self.path not in ("/v1/backing","/v1/gift-song") or not hmac.compare_digest(self.headers.get("Authorization", ""), f"Bearer {TOKEN}"):
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if self.path == "/v1/gift-song":
                if not 0 < length <= 8192:
                    return self.send_error(413)
                return gift_request(self,json.loads(self.rfile.read(length)))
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
            if not isinstance(request, dict):
                raise ValueError()
            job_id = request["id"]
            if not isinstance(job_id, str) or not re.fullmatch(r"[a-f0-9]{8,32}", job_id):
                raise ValueError()
            # A lookup never allocates a slot or starts a second render.
            if len(request) == 1:
                with LOCK:
                    state = JOBS.get(job_id)
                if state is None:
                    self.send_response(410)
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    return
                return self.reply_backing(state)
            style, seconds = request["style"], request["duration"]
            source = request.get("source")
            if style not in STYLES or type(seconds) is not int or not 5 <= seconds <= 30 or not isinstance(source, str) or not 0 < len(source) <= 28_000_000:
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
        self.reply_backing(state)

    def reply_backing(self, state):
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
    port = int(os.environ.get("ACE_PORT","8765"))
    server = ThreadingHTTPServer(("127.0.0.1",port), Handler)
    if port == 8765 and Path("/usr/bin/caffeinate").exists():
        subprocess.Popen(["/usr/bin/caffeinate","-i","-w",str(os.getpid())])
    server.serve_forever()
