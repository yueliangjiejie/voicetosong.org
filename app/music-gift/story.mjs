export const occasions = ["Just because","Thanks","Birthday","Anniversary","In memory"];
const greetings = [
  ["This one's for you","Thank you","Happy birthday","Here's to another year","I miss you"],
  ["这首歌送给你","谢谢你","生日快乐","又一年有你","我又想你了"],
];

/** @param {{to:string,nickname?:string,we?:boolean,memory:string,idea?:string,events?:string[],note:string,occasion:string}} answers */
export function draftSong({to,nickname="",we=false,memory,idea="",events=[],note,occasion},alternate=false) {
  const zh = /[\u3400-\u9fff]/.test(memory+idea+events.join("")+note);
  let greeting = greetings[Number(zh)][Math.max(0,occasions.indexOf(occasion))];
  if(we&&occasion==="In memory")greeting=zh?"我们又想你了":"We miss you";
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
  const name=nickname.trim()||to.trim();
  const voice=zh?(we?"我们":"我"):(we?"we":"I");
  const opening=zh?name+"，"+voice+"还记得":name+", "+voice+" still remember";
  const thanks=zh?greeting+"，"+name:greeting+", "+name;
  // Leave whole phrases intact. The last answer is the hook, even with a long story.
  const chorus=[thanks,refrain];
  const verse=[opening,...scenes];
  if(alternate){
    verse[0]=refrain;
    chorus.unshift(opening);
  }else if(scenes.length<=6&&!refrain.includes("\n")&&!songProblem([...verse,refrain,...chorus].join("\n"))){
    chorus.unshift(refrain);
  }
  const motif=motifs.find(([pattern])=>pattern.test(memory+" "+idea+" "+events.join(" ")));
  if(motif&&scenes.length<6&&!/\bfor two\b|两个人的天/i.test(scenes.join(" "))){
    const echo=zh?motif[2]:motif[1];
    if(!songProblem([...verse,echo,...chorus].join("\n")))verse.push(echo);
  }
  return verse.join("\n")+"\n\n"+chorus.join("\n");
}

const motifs=[
  [/umbrella|雨伞|撑伞|黄伞/i,"A little sky for two","小小的伞，两个人的天"],
  [/\brain\b|下雨|雨点/i,"The rain keeps time against the window","雨点在窗上轻轻打拍子"],
  [/paper|draw|paint|纸|画/i,"A little world in a folded page","一张纸，折起小小的世界"],
  [/kitchen|soup|厨房|热汤/i,"Home is a song the kettle sings","家是水壶哼的那首歌"],
  [/\bbike\b|单车|自行车/i,"Two wheels and a little more sky","两个轮子，追着风跑"],
];

/** Keep the first and last scene and exact quote before filling in additional lines. */
export function shortSong(draft,note){
  const [verse]=draft.split("\n\n");
  const lines=verse.split("\n");
  const keep=new Set([0,lines.length-1]);
  const assemble=()=>lines.filter((_,i)=>keep.has(i)).join("\n")+"\n\n"+note.trim();
  for(let i=1;i<lines.length-1;i++){
    keep.add(i);
    if(songProblem(assemble()))keep.delete(i);
  }
  return songProblem(assemble())?"":assemble();
}

export function promptFor(text){
  if(/\brain\b|umbrella|storm|雨|伞/i.test(text))return "Who stayed dry? What did you notice about the other person later?";
  if(/paper|draw|paint|card|画|纸|卡片/i.test(text))return "If you unfolded it today, what would you see in the corner?";
  if(/cook|bake|kitchen|soup|饭|粥|厨房/i.test(text))return "What smell or sound would take you back to that kitchen?";
  if(/school|bike|ride|walk|学校|放学|单车/i.test(text))return "Where would they wait for you? What did they always say?";
  return "What would only the two of you recognize?";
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
