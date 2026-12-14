import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { tracks } from "../app/music-gift/tracks.mjs";

test("gift previews use separate local clips and ordered cues for the full song", () => {
  for (const t of tracks) {
    assert.equal(t.times.length,t.lines.length);
    assert(t.times.every((v,i)=>v>=0 && (!i || v>t.times[i-1])));
    const clip=readFileSync("public"+t.clip), full=readFileSync("public"+t.file);
    assert(clip.length > 200000 && clip.length < full.length);
    assert.equal(full.subarray(0,3).toString(),"ID3");
    if(t.instrumental){
      assert.equal(t.lines.length,0);
      assert.equal(t.seconds,24);
    }else assert(t.lines.some(line=>line.includes("Happy birthday")));
  }
});

test("gift player links to Voicetosong, without local inference or a checkout", () => {
  const view=readFileSync("app/music-gift/letter.js","utf8");
  assert.match(view,/https:\/\/voicetosong\.org\//);
  assert.doesNotMatch(view + readFileSync("app/music-gift/Gift.tsx","utf8"),/acemusic\.ai|127\.0\.0\.1|\/api\/(flash|pay|generate)/);
});

test("the final second of every gift soundtrack is audible before the closing fade",()=>{
  for(const t of tracks){
    const tail=execFileSync(ffmpeg,["-v","error","-sseof","-1.25","-i","public"+t.file,"-ac","1","-ar","8000","-f","s16le","-"]);
    let power=0;
    for(let i=0;i<tail.length;i+=2)power+=(tail.readInt16LE(i)/32768)**2;
    assert.ok(Math.sqrt(power/(tail.length/2))>0.006, t.title+" has a silent tail");
  }
});
