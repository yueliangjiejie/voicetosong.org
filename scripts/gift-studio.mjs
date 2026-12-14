// Local preview of the exported gift route. No production tunnel, login or checkout.
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { extname, resolve } from "node:path";
import { spawn } from "node:child_process";
import { handleApi } from "../backend/api.mjs";
import { randomToken } from "../backend/store.mjs";

const origin="http://127.0.0.1:8791";
const root=resolve("dist"),engine=homedir()+"/.local/share/voicetosong-magenta";
const types={".html":"text/html; charset=utf-8",".css":"text/css",".js":"application/javascript",".svg":"image/svg+xml",".mp3":"audio/mpeg",".woff2":"font/woff2",".png":"image/png",".txt":"text/plain"};
const db=new DatabaseSync(":memory:");
for(const sql of readdirSync("migrations").filter(f=>f.endsWith(".sql")).sort())db.exec(readFileSync("migrations/"+sql,"utf8"));
function prepare(sql){
  const stmt=db.prepare(sql);
  function bind(...args){
    return {run:()=>({meta:stmt.run(...args)}),all:()=>({results:stmt.all(...args)}),first:()=>stmt.get(...args)??null};
  }
  return {...bind(),bind};
}
function batch(statements){
  db.exec("BEGIN");
  try{const results=statements.map(s=>s.run());db.exec("COMMIT");return results;}
  catch(e){db.exec("ROLLBACK");throw e;}
}
function asset(path){
  const file=resolve(root,"."+decodeURIComponent(path)+(path.endsWith("/")?"index.html":""));
  const type=types[extname(file)];
  if(!file.startsWith(root+"/")||!type)return new Response(null,{status:404});
  return new Response(readFileSync(file),{headers:{"Content-Type":type}});
}
const env={DB:{prepare,batch},ASSETS:{fetch:req=>asset(new URL(req.url).pathname)},SHIPSITE_ENVIRONMENT:"local",
  GIFT_SINGING_ENABLED:"true",MAGENTA_BACKING_URL:"https://localhost",MAGENTA_BRIDGE_TOKEN:randomToken()};
const bridge=spawn(engine+"/venv/bin/python",["scripts/magenta-backing-server.py"],{stdio:"inherit",env:{
  PATH:process.env.PATH,HOME:homedir(),ACE_PORT:"8767",MAGENTA_BRIDGE_TOKEN:env.MAGENTA_BRIDGE_TOKEN,
  ACE_MODELS:engine+"/ace-models",ACE_SYNTH_BIN:engine+"/ace/build/ace-synth",DYLD_LIBRARY_PATH:engine+"/ace/build",
}});
bridge.on("exit",()=>process.exit(1));
process.on("exit",()=>bridge.kill());
for(const sig of ["SIGINT","SIGTERM"])process.on(sig,()=>process.exit());
const send=globalThis.fetch;
globalThis.fetch=(url,options)=>{
  if(String(url)==="https://localhost/v1/backing"&&options.body===JSON.stringify({probe:true}))return send("http://127.0.0.1:8767/v1/backing",options);
  if(String(url)!=="https://localhost/v1/gift-song")throw Error("Unexpected outbound request");
  return send("http://127.0.0.1:8767/v1/gift-song",options);
};
createServer(async(req,res)=>{
  try{
    if(req.headers.host!==new URL(origin).host)throw Error();
    const url=new URL(req.url,origin);
    if(url.origin!==origin)throw Error();
    if(url.pathname==="/music-gift"||url.pathname==="/")return res.writeHead(302,{Location:"/music-gift/"}).end();
    let response;
    if(url.pathname.startsWith("/api/gifts/")||url.pathname==="/api/generate/status"){
      if(!["GET","POST"].includes(req.method)||Number(req.headers["content-length"]||0)>16777216)throw Error();
      const request=new Request(url,{method:req.method,headers:req.headers,body:req.method==="POST"?req:undefined,duplex:"half"});
      response=await handleApi(request,env,url,{});
    }else if(url.pathname.startsWith("/api/"))response=new Response(null,{status:404});
    else response=asset(url.pathname);
    const headers=Object.fromEntries(response.headers);
    if(headers["set-cookie"])headers["set-cookie"]=headers["set-cookie"].replace("; Secure;",";");
    res.writeHead(response.status,{...headers,"Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' data: blob:"});
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(404).end();}
}).listen(8791,"127.0.0.1",()=>console.log(origin+"/music-gift/ · Local links only. Download your gift before stopping."));
