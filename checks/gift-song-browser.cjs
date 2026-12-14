// Requires scripts/gift-studio.mjs. Uses the actual local synthesizer and local gift API.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require(process.env.PLAYWRIGHT_PATH||"playwright");
const dir=path.resolve(".cache/song-qa");
fs.mkdirSync(dir,{recursive:true});
const base="http://127.0.0.1:8791/music-gift/";
(async()=>{
  const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  const p=await b.newPage({viewport:{width:1280,height:960}});
  const click=t=>p.getByText(t,{exact:true}).first().click({timeout:7000});
  const errors=[];
  p.on("pageerror",e=>errors.push(e.message));
  p.on("response",r=>{if(r.url().includes("/api/gifts/"))console.log(r.url().split("/").pop(),r.status())});
  try{
    await p.goto(base);
    await p.locator('input[required]').first().fill("妈妈");
    await p.locator('input[required]').last().fill("小满");
    await click("Thanks");await click("Tell your story →");
    await p.locator("textarea").first().fill("下雨你总这样讲。往我这边来一点。我的书包没有湿。你的袖子湿了一半。");
    await p.locator("textarea").nth(1).fill("我把黄伞画大了一圈");
    await click("I kept it safe");
    await p.locator("textarea").nth(2).fill("我把画藏进外套");
    await p.locator("textarea").last().fill("今天换我为你撑伞");
    await p.screenshot({path:dir+"/story.png",fullPage:true});
    await click("Choose the music →");
    const lyrics=p.getByPlaceholder("One line per row");
    const draft=await lyrics.inputValue();
    assert.match(draft,/我的书包没有湿[\s\S]*我把黄伞画大了一圈[\s\S]*我把画藏进外套[\s\S]*今天换我为你撑伞/);
    const words="下雨你总这样讲\n往我这边来一点\n我的书包没有湿\n你的袖子湿了一半\n\n妈妈 往我这边来一点\n我把黄伞画大了一圈\n妈妈 往我这边来一点\n今天换我为你撑伞";
    await lyrics.fill(words);await click("Review & sing →");
    await click("Generate my song");
    await p.locator(".mg-song[controls],.mg-singer [role=alert]").first().waitFor({timeout:370000});
    assert.equal(await p.locator(".mg-singer [role=alert]").count(),0);
    await p.waitForFunction(()=>document.querySelector(".mg-song").duration>10);
    const duration=await p.locator(".mg-song").evaluate(a=>a.duration);
    console.log("Sung duration",duration);
    await p.getByText(/Edit lyrics ·/).click();
    await lyrics.fill(words+"呀");
    assert(await p.getByText("Preview my gift",{exact:true}).isDisabled());
    await lyrics.fill(words);
    await p.locator(".mg-song[controls]").waitFor();
    await p.locator(".mg-sync summary").click();
    for(const t of [.4,4.9,9.7,14.5,19.1,24.1,28.5,33.1]){
      await p.locator(".mg-song").evaluate((a,time)=>a.currentTime=time,t);
      await p.getByRole("button",{name:/Mark ·/}).click();
    }
    await p.getByText("All lines timed").waitFor();
    const sharp=require("sharp");
    const art=await Promise.all(["public/music-gift/cover.svg","checks/fixtures/umbrella-drawing.svg"].map(async (file,i)=>({
      name:"picture"+i+".png",mimeType:"image/png",buffer:await sharp(file,{density:144}).png().toBuffer(),
    })));
    await p.locator("input[multiple]").setInputFiles(art);
    await p.getByLabel("Remove photo 2").waitFor();
    await p.screenshot({path:dir+"/song.png",fullPage:true});
    await click("Preview my gift");
    const dl=async(label,file)=>{const event=p.waitForEvent("download");await click(label);await (await event).saveAs(dir+"/"+file)};
    await dl("Save MP3","story.mp3");await dl("Download gift","story.html");
    const bytes=fs.readFileSync(dir+"/story.mp3");
    assert(bytes.length>100000);
    assert(!fs.readdirSync("public/music-gift").filter(f=>f.endsWith(".mp3")).some(f=>fs.readFileSync("public/music-gift/"+f).equals(bytes)));
    await click("Create gift link");
    const link=await p.getByLabel("Gift link").inputValue();
    const q=await b.newPage({viewport:{width:390,height:844}});
    q.on("pageerror",e=>errors.push(e.message));
    await q.goto(link);await q.locator(".unseal").click();
    await q.waitForFunction(()=>document.querySelector(".letter audio")?.currentTime>.3);
    assert.equal(await q.locator(".message").innerText(),"今天换我为你撑伞");
    assert.equal(await q.locator(".words p").count(),8);
    assert.equal(await q.locator(".slides button").count(),2);
    assert.equal(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    const delivered=await q.locator(".letter audio").evaluate(a=>a.src.split(",")[1]);
    assert(bytes.equals(Buffer.from(delivered,"base64")));
    await q.locator(".letter audio").evaluate(a=>a.currentTime=20);
    await q.locator(".words p:nth-child(5).singing").waitFor();
    await q.locator(".letter audio").evaluate(a=>a.currentTime=26);
    await q.locator('[aria-label="Photo 2 of 2"][aria-pressed=true]').waitFor();
    await q.screenshot({path:dir+"/phone.png",fullPage:true});
    await q.locator(".letter audio").evaluate(a=>a.currentTime=a.duration-1);
    await q.waitForFunction(()=>document.querySelector(".letter audio").ended);
    p.once("dialog",d=>d.accept());await click("Turn off link");await p.getByText("Link and QR code turned off.").waitFor();
    await q.reload();await q.getByText(/may have expired/).waitFor();
    await q.goto(require("node:url").pathToFileURL(dir+"/story.html").href);
    await q.locator(".unseal").click();await q.waitForFunction(()=>document.querySelector(".letter audio")?.currentTime>.2);
    await click("← Edit gift");
    await click("Add a spoken ending · up to 23 s");await p.waitForTimeout(2100);
    await p.getByText(/Stop recording/).click();
    await p.getByText("Remove spoken ending").waitFor();
    await p.waitForFunction(d=>document.querySelector(".mg-song").duration>d+1,duration);
    await click("Remove spoken ending");
    assert.deepEqual(errors,[]);
    console.log("Real song, edit invalidation, recipient MP3 match, photo switch, revoke, offline playback and simulated mic ending OK");
  }catch(e){
    await p.screenshot({path:dir+"/error.png",fullPage:true});
    console.error(await p.locator('[role=alert]').allTextContents(),errors);
    throw e;
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
