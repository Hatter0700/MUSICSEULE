// Explicit opt-in for a dedicated Supabase test project. No email, personal media or existing account is used.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright-core";
import { silence } from "./silence.mjs";

const { NEXT_PUBLIC_SUPABASE_URL:url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:key,
  SUPABASE_SERVICE_ROLE_KEY:secret, MUSICSEULE_TEST_HOST:host } = process.env;
if (!host || !url || !key || !secret || new URL(url).hostname !== host) throw Error("Check dedicated test host");
const options = { auth:{persistSession:false,autoRefreshToken:false} };
const service = createClient(url,secret,options);
const guest = createClient(url,key,options);
const origin = "http://127.0.0.1:31884";
let browser, server, audio, stage;
const users = [];
const step = s => { stage=s; console.log(s); };
async function ok(query) {
  const { data,error } = await query;
  if (error) throw Error(error.code || error.name || "service_error");
  return data;
}
async function createAccount() {
  const email = "artist-test-" + randomUUID() + "@example.com";
  const password = randomUUID() + "Aa!3";
  const { user } = await ok(service.auth.admin.createUser({email,password,email_confirm:true}));
  users.push(user.id);
  const client = createClient(url,key,options);
  await ok(client.auth.signInWithPassword({email,password}));
  return {client,id:user.id,email,password};
}
const button = (scope,name) => scope.getByRole("button",{name,exact:true});
try {
  step("Preflight schema and launch local production server");
  await ok(guest.from("artist_pages").select("artist_id").limit(0));
  await ok(service.storage.getBucket("artist-images"));
  server = spawn(process.execPath,["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","31884"],{
    stdio:"ignore",windowsHide:true,
  });
  for(let i=0;i<60;i++) {
    if(server.exitCode !== null) throw Error("server_failed");
    if(await fetch(origin+"/login").then(r=>r.ok).catch(()=>false)) break;
    await wait(250);
  }
  browser = await chromium.launch({channel:process.env.BROWSER_CHANNEL || "msedge",headless:true});
  const page = await browser.newPage({viewport:{width:390,height:844}});
  page.setDefaultTimeout(25000);
  step("Create temporary artist and listener");
  const artist = await createAccount();
  const fan = await createAccount();
  await ok(artist.client.rpc("enable_artist"));
  const path = "/artists/" + artist.id;
  const pageRow = db => db.from("artist_pages").select("*").eq("artist_id",artist.id).maybeSingle();
  const download = name => guest.storage.from("artist-images").download(name);
  await page.goto(origin+"/login?next="+encodeURIComponent(path));
  await page.locator("#email").fill(artist.email);
  await page.locator("#password").fill(artist.password);
  await page.locator(".action-group button").first().click();
  await page.waitForURL(origin+path);
  await button(page,"布置主页").click();
  const editor = page.getByRole("dialog");
  step("Publish a custom page before the first track, including processed avatar and banner");
  const photo = await editor.locator("svg[viewBox='0 0 1440 330']").screenshot({type:"jpeg"});
  await editor.getByLabel("音乐人名称").fill("临时验收音乐人");
  await editor.getByLabel("城市").fill("泉州");
  await editor.getByLabel("自述").fill("仅用于验收的临时主页");
  await button(editor,"暮紫").click();
  for (const [i,label] of ["头像","背景"].entries()) {
    await editor.locator("input[type=file]").nth(i).setInputFiles({name:"sample.jpg",mimeType:"image/jpeg",buffer:photo});
    await button(editor,"移除"+label).waitFor();
  }
  await button(editor,"保存并公开").click();
  await editor.waitFor({state:"detached"});
  const data = await ok(pageRow(guest));
  assert.ok(data && data.name==="临时验收音乐人" && data.theme==="iris" && data.city==="泉州");
  for (const image of [data.banner,data.avatar]) {
    assert.ok(image.startsWith(artist.id+"/"));
    assert.ok((await ok(download(image))).size>0);
  }
  const visitor = await browser.newPage({viewport:{width:1280,height:850}});
  await visitor.goto(origin+path);
  await visitor.getByRole("heading",{name:"临时验收音乐人"}).waitFor();
  await visitor.locator("main header img").waitFor();
  assert.equal(await button(visitor,"编辑主页").count(),0);
  step("Reject cross-account writes, verify private follow and latest published work");
  assert.deepEqual(await ok(fan.client.from("artist_pages").update({bio:"other"}).eq("artist_id",artist.id).select("artist_id")),[]);
  await ok(fan.client.from("artist_follows").insert({listener_id:fan.id,artist_id:artist.id}));
  const follows = db => db.from("followed_artists").select("*").eq("artist_id",artist.id);
  assert.equal((await ok(follows(artist.client))).length,0);
  assert.ok((await follows(guest)).error);
  assert.equal((await ok(follows(fan.client)))[0].track_id,null);
  audio = "audio/"+artist.id+"/"+randomUUID()+".wav";
  await ok(artist.client.storage.from("track-assets").upload(audio,silence(4),{contentType:"audio/wav"}));
  const track = await ok(artist.client.from("tracks").insert({title:"临时静音样本",artist_name:"原始署名",
    audio_url:audio,created_by:artist.id,rights_confirmed:true,rights_confirmed_at:new Date().toISOString()}).select("id").single());
  assert.equal((await ok(follows(fan.client)))[0].track_id,track.id);
  step("Save an artist pick and verify automatic removal on unpublish");
  await page.reload();
  await button(page,"编辑主页").click();
  await editor.getByLabel("从这首听起").selectOption(String(track.id));
  await editor.getByLabel("推荐语").fill("临时推荐语");
  await button(editor,"保存并公开").click();
  await editor.waitFor({state:"detached"});
  assert.equal((await ok(pageRow(guest))).pinned_id,track.id);
  await ok(artist.client.from("tracks").update({status:"draft"}).eq("id",track.id).select("id").single());
  const withoutPick = await ok(pageRow(guest));
  assert.equal(withoutPick.pinned_id,null);
  assert.equal(withoutPick.note,"");
  assert.equal((await ok(follows(fan.client)))[0].track_id,null);
  step("Withdraw page, revoke both public images, retain follow until listener removes it");
  await button(page,"编辑主页").click();
  await button(editor,"撤下公开资料").click();
  await button(editor,"确认撤下").click();
  await editor.waitFor({state:"detached"});
  assert.equal(await ok(pageRow(guest)),null);
  assert.equal((await ok(follows(fan.client))).length,1);
  await ok(fan.client.from("artist_follows").delete().eq("artist_id",artist.id));
  assert.equal((await ok(follows(fan.client))).length,0);
  assert.ok((await download(data.avatar)).error && (await download(data.banner)).error);
  assert.equal((await ok(service.storage.from("artist-images").list(artist.id))).length,0);
  console.log("PASS live Supabase artist flow");
} catch (err) {
  console.error("FAIL",stage,err.name,/^[a-z0-9_]+$/i.test(err.message) ? err.message :
    err.message.split("\n").find(s=>s.includes("waiting for") && !s.includes("http"))?.slice(0,160));
  process.exitCode=1;
} finally {
  await browser?.close();
  server?.kill();
  const artist = users[0];
  async function cleanup(name,fn) {
    for(let i=0;i<3;i++) {
      try { await fn(); return; } catch { await wait(500); }
    }
    console.error("Could not remove temporary",name);
    process.exitCode=1;
  }
  if (artist) {
    await cleanup("page",()=>ok(service.from("artist_pages").delete().eq("artist_id",artist)));
    await cleanup("tracks",()=>ok(service.from("tracks").delete().eq("created_by",artist)));
    await cleanup("pictures",async()=>{
      const bucket = service.storage.from("artist-images");
      const rows = await ok(bucket.list(artist));
      if (rows.length) await ok(bucket.remove(rows.map(row=>artist+"/"+row.name)));
    });
    if (audio) await cleanup("audio",()=>ok(service.storage.from("track-assets").remove([audio])));
  }
  for(const id of users.reverse()) await cleanup("account",()=>ok(service.auth.admin.deleteUser(id)));
  console.log("Temporary data cleanup finished");
}
