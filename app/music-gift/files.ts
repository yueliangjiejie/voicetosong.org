export type Letter = {
  to:string; from:string; note:string; photos:string[]; cover:string; lines:string[];
  selected?:number; clips?:string[]; photoLines?:number[]; invite?:boolean; times:number[]; song:string; builtIn:boolean; sung?:boolean; verse?:boolean; dedication?:string[];
};

export function dataURL(file:Blob):Promise<string> {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result));
    reader.onerror=reject;
    reader.readAsDataURL(file);
  });
}

export async function photo(file:File) {
  if (!["image/jpeg","image/png","image/webp"].includes(file.type) || file.size>10*1024**2) throw Error();
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement("canvas");
  canvas.width=Math.round(bitmap.width*scale)||1;
  canvas.height=Math.round(bitmap.height*scale)||1;
  canvas.getContext("2d")!.drawImage(bitmap,0,0,canvas.width,canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg",.84);
}

export function saveGift(data:Letter,css:string,js:string) {
  const packed=JSON.stringify(data).replaceAll("<","\\u003c");
  const html=`<!doctype html><html lang="en-US"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
<title>A song for you · Voicetosong</title>
<style>*{box-sizing:border-box}body{margin:0;padding:5vw 4vw;background:linear-gradient(120deg,#f2f5ff,#dae4ff);min-height:100svh;display:grid;align-items:center}${css}</style>
</head><body><main></main><script type="module">
${js}
openLetter(document.querySelector("main"),${packed});
</script></body></html>`;
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;
  link.download="Music-Gift.html";
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
