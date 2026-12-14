export type Letter = {
  to:string; from:string; note:string; photos:string[]; cover:string; lines:string[];
  times:number[]; song:string; builtIn:boolean;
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

// The downloadable wrapper ships as a build-time template (letter.html) whose
// css and js are assembled server-side in page.tsx; authored client code never
// embeds a script tag. This only substitutes the recipient's personal data.
export function saveGift(data:Letter,shell:string) {
  const packed=JSON.stringify(data).replaceAll("<","\\u003c");
  const html=shell.replace("__GIFT_DATA__",()=>packed);
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url;
  link.download="Music-Gift.html";
  link.click();
  window.setTimeout(()=>URL.revokeObjectURL(url),30000);
}
