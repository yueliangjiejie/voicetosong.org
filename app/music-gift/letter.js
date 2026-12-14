// The downloaded page runs this same player offline. Personal text goes through textContent.
export function openLetter(root, data, preview = false) {
  root.innerHTML = `<article class="letter">
    <div class="letter-art"><img alt="Music gift cover"><div class="slides"></div></div>
    <div class="inside">
      <span class="eyebrow">VOICETOSONG · MUSIC GIFT</span>
      <h1></h1><p class="sender"></p><p class="message" hidden></p>
      <button class="unseal">Open your song　▶</button>
      <div class="playback" hidden><audio controls preload="metadata"></audio><h2 class="words-title"></h2><div class="words" tabindex="0"></div>
      <details class="dedication" hidden><summary>A note just for you</summary><p></p></details></div>
      <small><span class="credit"></span>Made with <a href="https://voicetosong.org/" target="_blank" rel="noopener noreferrer">Voicetosong</a></small>
    </div></article>`;
  const get = selector => root.querySelector(selector);
  const zh=data.sung&&/[一-鿿]/.test(data.lines.join(""));
  if(zh){
    get(".letter").lang="zh-CN";
    get(".unseal").textContent="打开这首歌　▶";
  }
  get(".credit").textContent = data.builtIn || data.sung ? "AI vocals · " : "";
  get("h1").textContent = (zh?"写给":"For ") + data.to;
  get(".message").textContent = data.note;
  get(".sender").textContent = (zh?"来自":"With love, ") + data.from;
  get(".words-title").textContent=zh?"歌词":data.builtIn||data.sung?"Song lyrics":"A verse for you";
  if(data.dedication?.length){
    get(".dedication").hidden=false;
    get(".dedication").open=true;
    get(".dedication p").textContent=data.dedication.join("\n");
  }
  const pictures = data.photos.length ? data.photos : [data.cover];
  const image = get("img"), audio = get("audio");
  let slide = 0, last = -1;
  function show(index) {
    slide = index;
    image.src = pictures[index];
    get(".slides").querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed", String(i===slide)));
  }
  if (pictures.length > 1) pictures.forEach((_,i)=>{
    const choice=document.createElement("button");
    choice.setAttribute("aria-label","Photo " + (i+1) + " of " + pictures.length);
    choice.onclick=()=>show(i);
    get(".slides").append(choice);
  });
  show(0);
  let touch=0;
  image.ontouchstart=e=>{ touch=e.touches[0].clientX; };
  image.ontouchend=e=>{
    const dx=touch-e.changedTouches[0].clientX;
    if(Math.abs(dx)>35) show((slide+Math.sign(dx)+pictures.length)%pictures.length);
  };
  const lines=data.lines.map(text=>{
    const p=document.createElement("p");
    p.textContent=text;
    get(".words").append(p);
    return p;
  });
  function sync() {
    const i=data.times.filter(t=>t<=audio.currentTime).length-1;
    if(i!==last){
      lines.forEach((line,n)=>line.classList.toggle("singing",n===i));
      const box=get(".words");
      box.scrollTop=i<0 ? 0 : lines[i].offsetTop-box.clientHeight/2+lines[i].offsetHeight/2;
      last=i;
    }
  }
  let lastPhoto=-1;
  if (preview) {
    audio.setAttribute("controlsList","nodownload");
    audio.onseeking=()=>{ if(audio.currentTime>15) audio.currentTime=0; };
  }
  audio.ontimeupdate=()=>{
    if(preview && audio.currentTime>=15){audio.pause();audio.currentTime=0;}
    if(pictures.length>1 && Number.isFinite(audio.duration) && audio.duration>0){
      const fraction=data.sung&&data.times.length>=pictures.length
        ? Math.max(0,data.times.filter(t=>t<=audio.currentTime).length-1)/data.times.length
        : audio.currentTime/audio.duration;
      const frame=data.photoLines?.length===pictures.length
        ? Math.max(0,data.photoLines.filter(n=>data.times[n]<=audio.currentTime).length-1)
        : Math.min(pictures.length-1,Math.floor(fraction*pictures.length));
      if(frame!==lastPhoto){show(frame);lastPhoto=frame;}
    }
    sync();
  };

  audio.src=data.song;
  get(".unseal").onclick=()=>{
    get(".unseal").hidden=true;
    get(".message").hidden=false;
    get(".letter").classList.add("opened");
    get(".playback").hidden=false;
    audio.play().catch(()=>audio.focus());
    sync();
  };
  return ()=>{audio.pause();root.replaceChildren();};
}
