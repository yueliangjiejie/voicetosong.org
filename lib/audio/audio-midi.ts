// A small, local monophonic pitch tracker. No models, audio uploads or dependencies.
export const ANALYSIS_RATE = 12000;
export const MAX_SECONDS = 60;
export const MAX_BYTES = 20 * 1024 * 1024;
export const MIDI_TICKS_PER_SECOND = 960; // 480 PPQ at 120 BPM.
export type MidiNote = { pitch: number; start: number; end: number };
const FRAME = 640, HOP = 180, WINDOW = 430, MIN_LAG = 11, MAX_LAG = 200;
const MIN_NOTE = 36, MAX_NOTE = 83; // approximately C2–B5.
const MIN_FRAMES = 5;
const frequency = (pitch: number) => 440 * 2 ** ((pitch - 69) / 12);

function pitchAt(input: Float32Array, center: number, floor: number, diff: Float64Array): number | null {
  const offset = center - FRAME / 2;
  let energy = 0, mean = 0;
  for (let i=0; i<WINDOW; i++) {
    const value = input[offset+i] || 0;
    energy += value * value; mean += value;
  }
  if (Math.sqrt(Math.max(0, energy/WINDOW - (mean/WINDOW)**2)) < floor) return null;
  let cumulative = 0;
  diff[0] = 1;
  for (let lag=1; lag<=MAX_LAG; lag++) {
    let sum=0;
    for (let j=0; j<WINDOW; j++) {
      const d=(input[offset+j] || 0)-(input[offset+j+lag] || 0);
      sum += d*d;
    }
    cumulative += sum;
    diff[lag] = cumulative>1e-12 ? sum*lag/cumulative : 1;
  }
  let best=-1;
  for (let lag=MIN_LAG; lag<=MAX_LAG; lag++) {
    if (diff[lag] < .15) {
      while(lag<MAX_LAG && diff[lag+1]<diff[lag]) lag++;
      best=lag; break;
    }
  }
  if(best<0) return null;
  // Quadratic interpolation around the minimum reduces pitch quantization.
  let period=best;
  if(best>MIN_LAG && best<MAX_LAG) {
    const a=diff[best-1], b=diff[best], c=diff[best+1];
    const denom=a-2*b+c;
    if(Math.abs(denom)>1e-9)period+=Math.max(-.5,Math.min(.5,.5*(a-c)/denom));
  }
  const pitch=69+12*Math.log2(ANALYSIS_RATE/period/440);
  return pitch>=MIN_NOTE-.35&&pitch<=MAX_NOTE+.35?Math.round(pitch):null;
}

function groupPitches(pitches: (number|null)[], seconds: number): MidiNote[] {
  // Suppress isolated note errors without inventing pitch across rests.
  const clean=pitches.map((p,i)=>i>0&&i<pitches.length-1&&p!==null&&pitches[i-1]!==null&&pitches[i-1]===pitches[i+1]?pitches[i-1]:p);
  const notes: MidiNote[]=[];
  for(let i=0;i<clean.length;) {
    const pitch=clean[i]; let j=i+1;
    while(j<clean.length&&clean[j]===pitch)j++;
    if(pitch!==null&&j-i>=MIN_FRAMES) {
      const start=Math.max(0,(i-.5)*HOP/ANALYSIS_RATE);
      const end=Math.min(seconds,(j-.5)*HOP/ANALYSIS_RATE);
      if(end>start)notes.push({pitch,start,end});
    }
    i=j;
  }
  return notes;
}

export async function audioToNotes(input: Float32Array, onProgress?: (progress:number)=>void, signal?: AbortSignal): Promise<MidiNote[]> {
  if(!input.length || input.length>ANALYSIS_RATE*MAX_SECONDS)throw new RangeError("Audio must be up to 60 seconds.");
  let peak=0;
  for(const v of input) if(Number.isFinite(v)) peak=Math.max(peak,Math.abs(v));
  if(peak<.001)return [];
  const floor=Math.max(.001,peak*.025);
  const diff=new Float64Array(MAX_LAG+1), pitches:(number|null)[]=[];
  const frames=Math.ceil(input.length/HOP);
  for(let i=0;i<frames;i++) {
    if(signal?.aborted)throw new Error("cancelled");
    pitches.push(pitchAt(input,i*HOP,floor,diff));
    if(i%48===47) {
      onProgress?.((i+1)/frames);
      // Give the browser a chance to repaint and process cancel clicks.
      await new Promise<void>(resolve=>setTimeout(resolve,0));
    }
  }
  onProgress?.(1);
  if(signal?.aborted)throw new Error("cancelled");
  return groupPitches(pitches,input.length/ANALYSIS_RATE);
}

const be16=(n:number)=>[(n>>>8)&255,n&255];
const be32=(n:number)=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];
function vlq(n:number):number[] {
  const parts=[n&127];
  while((n>>>=7)>0)parts.unshift((n&127)|128);
  return parts;
}
// SMF format 0, one track, channel 1, program 0. Explicit tempo and note-off.
export function notesToMidi(notes: MidiNote[]): Uint8Array {
  const track=[0,0xff,0x51,3,0x07,0xa1,0x20,0,0xc0,0];
  let tick=0;
  for(const n of notes) {
    const start=Math.round(n.start*MIDI_TICKS_PER_SECOND),end=Math.round(n.end*MIDI_TICKS_PER_SECOND);
    if(!Number.isInteger(n.pitch)||n.pitch<0||n.pitch>127||!Number.isFinite(start)||!Number.isFinite(end)||start<tick||end<=start||end>MAX_SECONDS*MIDI_TICKS_PER_SECOND)throw new RangeError("Invalid note timing or pitch");
    track.push(...vlq(start-tick),0x90,n.pitch,88,...vlq(end-start),0x80,n.pitch,0);
    tick=end;
  }
  track.push(0,0xff,0x2f,0);
  return Uint8Array.from([77,84,104,100,...be32(6),...be16(0),...be16(1),...be16(480),77,84,114,107,...be32(track.length),...track]);
}
export function noteName(p:number):string {
  return ["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][p%12]+(Math.floor(p/12)-1);
}
export function synthNotes(notes: MidiNote[], duration:number): Float32Array {
  const signal=new Float32Array(Math.ceil(duration*ANALYSIS_RATE));
  for(const n of notes) {
    const first=Math.round(n.start*ANALYSIS_RATE), last=Math.min(signal.length,Math.round(n.end*ANALYSIS_RATE));
    for(let i=first;i<last;i++) {
      const time=(i-first)/ANALYSIS_RATE;
      const envelope=Math.min(1,(i-first)/100,(last-1-i)/100);
      const phase=2*Math.PI*frequency(n.pitch)*time;
      signal[i]=.48*envelope*(Math.sin(phase)+.18*Math.sin(2*phase));
    }
  }
  return signal;
}
export const SAMPLE_NOTES:MidiNote[]=[
  {pitch:60,start:.15,end:.65},{pitch:64,start:.78,end:1.28},{pitch:67,start:1.4,end:1.90},
  {pitch:67,start:2.02,end:2.52},{pitch:72,start:2.65,end:3.15},{pitch:69,start:3.28,end:3.78},
  {pitch:67,start:3.9,end:4.4},{pitch:60,start:4.53,end:5.03}
];
export function monoWav(samples:Float32Array):Uint8Array {
  const out=new Uint8Array(44+samples.length*2),v=new DataView(out.buffer);
  const tag=(offset:number,s:string)=>{for(let i=0;i<s.length;i++)out[offset+i]=s.charCodeAt(i);};
  tag(0,"RIFF");v.setUint32(4,out.length-8,true);tag(8,"WAVE");tag(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,ANALYSIS_RATE,true);v.setUint32(28,ANALYSIS_RATE*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,"data");v.setUint32(40,samples.length*2,true);
  for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,samples[i]))*32767),true);
  return out;
}
