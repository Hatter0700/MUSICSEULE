// Production UI with synthetic identities, silent audio and intercepted database/storage requests.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { silence } from "./silence.mjs";

const origin = "http://127.0.0.1:31879";
const artist = "11111111-1111-4111-8111-111111111111";
const listener = "22222222-2222-4222-8222-222222222222";
const url = origin + "/artists/" + artist;
const initial = ["缓慢的潮汐","屋顶花园","城市折线"].map((title,i) => ({
  id:i+1, status:"published", title, artist_name:"远岸", created_by:artist, audio_version:1,
  created_at:"2026-11-" + (23-i*5) + "T00:00:00Z", cover_url:"fixture/" + i + ".jpg",
}));
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","31879"],
  { windowsHide:true,stdio:"inherit" });
let browser;
let host, profile = null, tracks = [], following = false, saveFails = false;
const errors = [];
function cover(i) {
  const [sky,sea,sun] = [["#2c6069","#13263e","#f8c481"],["#b75130","#53253a","#ffc89e"],
    ["#3e335d","#18192a","#9db2ef"]][i-1];
  const lines = Array.from({length:50},(_,n) =>
    '<path d="M0 '+(130+3*n)+' q80 '+Math.sin(n*.13)*52+' 160 -10 t160 10" opacity=".55" fill="none" stroke="'+sun+'" />').join("");
  return '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><defs><linearGradient id="g" x2=".35" y2="1"><stop stop-color="'+sky+'"/><stop offset="1" stop-color="'+sea+'"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="'+(220-i*35)+'" cy="100" r="50" fill="'+sun+'"/>'+lines+'<text x="18" y="28" fill="white" font-family="Arial" font-size="10" letter-spacing="2">FIELD NOTES / 0'+i+'</text></svg>';
}
async function visit(id) {
  const page = await browser.newPage({viewport:{width:1340,height:1000},reducedMotion:"reduce"});
  page.setDefaultTimeout(6500);
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  if (id) {
    const session = { access_token:"local-only", refresh_token:"local-only", expires_at:Math.ceil(Date.now()/1000)+3600,
      user:{ id, email:"private@example.invalid" } };
    await page.context().addCookies([{ url:origin, name:"sb-"+host+"-auth-token",
      value:"base64-"+Buffer.from(JSON.stringify(session)).toString("base64url") }]);
  }
  await page.route("**/*",async route => {
    const req = route.request();
    const {origin:domain,hostname,pathname:path} = new URL(req.url());
    const method = req.method();
    const headers = { "access-control-allow-origin":"*", "access-control-allow-methods":"GET,POST,DELETE,OPTIONS",
      "access-control-allow-headers":req.headers()["access-control-request-headers"] || "*" };
    const send = (json,status=200) => route.fulfill({headers,status,json});
    if (method === "OPTIONS") return route.fulfill({status:204,headers});
    if (path.startsWith("/rest/v1/")) {
      host = hostname.split(".")[0];
      const table = path.split("/").pop();
      if (table === "profiles") return send([{ role:id===artist?"artist":"listener", display_name:"私人账户" }]);
      if (table === "tracks") return send(tracks);
      if (table === "artist_pages") {
        if (method === "GET") return send(profile?[profile]:[]);
        if (saveFails) return send({message:"Not saved"},403);
        assert.equal(id,artist);
        profile = method==="DELETE" ? null : req.postDataJSON();
        return send({artist_id:artist});
      }
      if (table === "artist_follows") {
        if (method!=="GET") following = method==="POST";
        return send(following?[{artist_id:artist}]:[]);
      }
      if (table === "followed_artists") return send(following?[{...profile,title:initial[0].title,track_id:1}]:[]);
      return send([]);
    }
    if (path.startsWith("/storage/v1/object/")) {
      if (method==="GET") return route.fulfill({headers,contentType:"image/jpeg",body:picture});
      return send(method==="DELETE" ? [] : {Key:"fixture"});
    }
    if (domain !== origin) return route.abort();
    if (path === "/api/viewer/admin") return send({adminId:null});
    if (path === "/api/signals") return send({session:"fixture"});
    if (path.endsWith("/cover")) return route.fulfill({contentType:"image/svg+xml",body:cover(Number(path.split("/")[3]))});
    if (path.endsWith("/audio")) return route.fulfill({contentType:"audio/wav",body:silence(30)});
    return route.continue();
  });
  await page.goto(url);
  return page;
}
const btn = (p,name) => p.getByRole("button",{name,exact:true});
async function fits(page) {
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth<=innerWidth &&
    [...document.querySelectorAll("dialog,fieldset")].every(el => el.scrollWidth<=el.clientWidth+1)));
}
async function shot(page,name) {
  if (!process.env.ARTIST_SCREENSHOTS) return;
  await page.evaluate(async () => { await document.fonts.ready; await Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))); });
  await page.screenshot({path:".local-archive/artist-"+name+".jpg",quality:90,fullPage:name!=="edit"});
}
let picture;
try {
  for (let i=0; i<60; i++) {
    if (server.exitCode!==null) throw Error("Test server failed");
    if (await fetch(origin+"/login").then(r=>r.ok).catch(()=>false)) break;
    await wait(250);
  }
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge",headless:true});
  const guest = await visit();
  await guest.getByText("这里暂时没有公开资料或作品").waitFor();
  const owner = await visit(artist);
  await btn(owner,"布置主页").click();
  const dialog = owner.getByRole("dialog");
  assert.equal(await dialog.getByLabel("音乐人名称").inputValue(),"");
  await dialog.getByLabel("音乐人名称").fill("远岸电台");
  await dialog.getByLabel("城市").fill("厦门");
  await dialog.getByLabel("音乐风格").fill("氛围电子、后摇、器乐");
  await dialog.getByLabel("自述").fill("我们在厦门的一间小屋里录音。\n\n喜欢用旧合成器、吉他和随身录音机，收集海边城市的日常。窗外的渡轮、雨后的骑楼，还有凌晨四点的第一班公交，都在歌里。");
  await dialog.getByLabel("个人网站或社交主页").fill("https://example.com/radio");
  await btn(dialog,"落日").click();
  await btn(dialog,"预览").click();
  await dialog.getByText("远岸电台",{exact:true}).waitFor();
  assert.equal(profile,null);
  await btn(dialog,"继续编辑").click();
  saveFails = true;
  await btn(dialog,"保存并公开").click();
  await dialog.getByRole("alert").waitFor();
  assert.equal(await dialog.getByRole("textbox",{name:"城市",exact:true}).inputValue(),"厦门");
  saveFails = false;
  await btn(dialog,"保存并公开").click();
  await btn(owner,"编辑主页").waitFor();
  assert.equal(profile.theme,"amber");
  await guest.reload();
  await guest.getByText("还没有公开作品").waitFor();
  await guest.evaluate(() => Object.defineProperty(navigator,"clipboard",{value:undefined,configurable:true}));
  await btn(guest,"分享主页").click();
  assert.equal(await guest.getByLabel("复制主页链接").inputValue(),url);
  assert.doesNotMatch(await guest.locator("main").innerText(),/私人账户|private@/);
  assert.equal(await btn(guest,"编辑主页").count(),0);
  await guest.locator("#global-keyword").fill("远岸电台");
  await guest.locator("#global-keyword").press("Enter");
  const result = guest.getByRole("region",{name:"匹配音乐人"}).getByRole("link");
  await result.click();
  await guest.getByText("还没有公开作品").waitFor();
  console.log("PASS empty artist, explicit identity, preview, save failure, retry and public page without tracks");

  tracks = [...initial,{...initial[0],id:4,title:"草稿作品",status:"draft"}];
  await owner.reload();
  await btn(owner,"编辑主页").click();
  await dialog.getByLabel("从这首听起").selectOption("2");
  await dialog.getByLabel("推荐语").fill("那天在楼顶收音，录到隔壁有人在弹琴。我们把这段声音留在了歌的最后。");
  await owner.setViewportSize({width:360,height:800});
  await owner.waitForFunction(()=>matchMedia("(max-width: 370px)").matches && document.querySelector("dialog").offsetWidth<=360);
  await fits(owner);
  await dialog.locator("fieldset").evaluate(el=>el.parentElement.scrollTop=0);
  assert.ok((await dialog.getByRole("heading").boundingBox()).y >= 0);
  await shot(owner,"edit");
  await btn(dialog,"保存并公开").click();
  await dialog.waitFor({state:"detached"});
  await guest.reload();
  await guest.getByText("音乐人自选").waitFor();
  assert.equal(await guest.locator("main article").count(),3);
  assert.equal(await guest.locator("main h3").first().innerText(),"屋顶花园");
  assert.match(await guest.getByRole("link",{name:"关注",exact:true}).getAttribute("href"),/next=%2Fartists%2F/);
  await shot(guest,"desktop");
  await guest.setViewportSize({width:390,height:844});
  await guest.waitForFunction(()=>matchMedia("(max-width: 400px)").matches);
  await shot(guest,"mobile");
  await fits(guest);
  await btn(guest,"展开自述").click();
  await btn(guest,"收起自述").click();
  await btn(guest,"播放《屋顶花园》").click();
  await guest.waitForFunction(()=>!document.querySelector("audio").paused);
  await btn(guest.locator("main"),"暂停《屋顶花园》").waitFor();
  const audio = await guest.locator("audio").elementHandle();
  const queue = guest.getByRole("dialog",{name:"播放队列"});
  const bar = guest.getByRole("complementary",{name:"全局播放器"});
  await btn(bar,"打开播放队列").click();
  await btn(queue,"上移 城市折线").click();
  const before = await queue.locator("li").allTextContents();
  await guest.keyboard.press("Escape");
  await guest.getByRole("link",{name:"发现音乐",exact:true}).click();
  await btn(guest,"搜索歌曲或音乐人").click();
  await guest.locator("#global-keyword").fill("远岸电台");
  await guest.locator("#global-keyword").press("Enter");
  await result.click();
  await guest.getByText("音乐人自选").waitFor();
  assert.ok(await audio.evaluate(el=>!el.paused && el===document.querySelector("audio")));
  await btn(bar,"打开播放队列").click();
  assert.deepEqual(await queue.locator("li").allTextContents(),before);
  await guest.keyboard.press("Escape");
  console.log("PASS artist name search before first track, audio and reordered queue preserved on return");
  console.log("PASS desktop/mobile layout, guest return link, private work excluded, pick playback");

  const fan = await visit(listener);
  await btn(fan,"关注").click();
  await btn(fan,"已关注").waitFor();
  await btn(fan,"账户菜单").click();
  await fan.getByRole("link",{name:"我的关注"}).click();
  await fan.getByText("最新作品 · 缓慢的潮汐").waitFor();
  await btn(fan,"已关注").click();
  await fan.getByText(/在音乐人主页点/).waitFor();
  assert.equal(following,false);
  console.log("PASS private follows, latest release link and unfollow");
  picture = await owner.locator("main article").first().locator("img").screenshot({type:"jpeg"});
  await btn(owner,"编辑主页").click();
  await dialog.locator("input[type=file]").first().setInputFiles({name:"avatar.jpg",mimeType:"image/jpeg",buffer:picture});
  await btn(dialog,"移除头像").waitFor();
  await btn(dialog,"保存并公开").click();
  await dialog.waitFor({state:"detached"});
  assert.ok(profile.avatar.startsWith(artist+"/avatar-"));
  await owner.reload();
  await owner.locator("main header img").waitFor();
  await owner.setViewportSize({width:320,height:640});
  await fits(owner);
  await btn(owner,"编辑主页").click();
  await fits(owner);
  await dialog.getByLabel("音乐人名称").fill("未保存的新名字");
  await btn(dialog,"取消").click();
  await btn(dialog,"放弃修改").click();
  await owner.getByRole("heading",{name:"远岸电台",exact:true}).waitFor();
  await btn(owner,"编辑主页").click();
  await btn(dialog,"撤下公开资料").click();
  await btn(dialog,"确认撤下").click();
  await dialog.waitFor({state:"detached"});
  assert.equal(profile,null);
  await owner.getByRole("heading",{name:"远岸",exact:true}).waitFor();
  assert.equal(await owner.locator("main article").count(),3);
  assert.deepEqual(errors,[]);
  console.log("PASS uploaded avatar, removal and legacy track attribution");
} finally {
  await browser?.close();
  server.kill();
}
