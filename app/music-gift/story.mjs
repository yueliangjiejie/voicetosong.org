export const occasions = ["Just because","Thanks","Birthday","Anniversary","In memory"];
const greetings = [
  ["This one's for you","Thank you","Happy birthday","Here's to another year","I miss you"],
  ["这首歌送给你","谢谢你","生日快乐","又一年有你","我又想你了"],
];

/** @param {{to:string,memory:string,idea?:string,events?:string[],note:string,occasion:string}} answers */
export function draftSong({to,memory,idea="",events=[],note,occasion},alternate=false) {
  const zh = /[\u3400-\u9fff]/.test(memory+idea+events.join("")+note);
  const greeting = greetings[Number(zh)][Math.max(0,occasions.indexOf(occasion))];
  // Keep details in the author's order. Prefer breath breaks over cutting a sentence in half.
  const scenes = [memory,idea,...events].flatMap(text=>text.trim().split(/\n+|(?<=[。？！；.!?;])\s*/u))
    .map(line=>line.trim()).filter(Boolean).flatMap(line=>{
      if(zh)return line.length>15?line.split(/(?<=[，、,])/u):[line];
      const words=line.split(/\s+/);
      if(words.length<=9)return [line];
      const width=Math.ceil(words.length/Math.ceil(words.length/8));
      return Array.from({length:Math.ceil(words.length/width)},(_,i)=>words.slice(i*width,(i+1)*width).join(" "));
    });
  const refrain = note.trim();
  const call = to.trim()+(zh?"，":",");
  const opening = zh ? "闭上眼就能看见" : "I close my eyes and I can see";
  const bridge = zh ? "这一次换我对你说" : "Let me sing it back to you";
  const verse = [alternate?refrain:call,scenes.length===1?opening:"",...scenes].filter(Boolean);
  const chorus = [alternate?call:bridge,greeting,refrain];
  if(scenes.length<=3 && !alternate && refrain.length<42 && !refrain.includes("\n"))chorus.unshift(refrain);
  return verse.join("\n")+"\n\n"+chorus.join("\n");
}

export function songProblem(lyrics){
  const words=lyrics.trim();
  if(!/[\p{L}]/u.test(words) || /[\[\]\u0000-\u0008\u000b-\u001f]/.test(words))return "Use plain lyrics without section tags.";
  const han=words.match(/[\u3400-\u9fff]/g)?.length||0;
  const latin=words.match(/[a-zA-Z]+(?:['’][a-zA-Z]+)*/g)?.length||0;
  if(words.length>480 || words.split("\n").filter(s=>s.trim()).length>12 || han+latin*1.5>96)
    return "Shorten the song to 12 lines and about 64 English words or 96 Chinese characters. Your original story stays here.";
  if(!han&&!latin)return "Try English or Mandarin for AI singing.";
  return "";
}
