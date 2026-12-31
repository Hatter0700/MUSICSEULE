// Run after next build. All browser data and media requests are intercepted.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { silence } from "./silence.mjs";
import { chromium } from "playwright-core";

const port = 31872;
const origin = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  windowsHide: true, stdio: "inherit",
});
const tracks = Array.from({ length: 24 }, (_, i) => ({
  id: i+1, title: "Track " + (i+1), artist_name: i === 0 ? "Moon 乐队" : "Artist", audio_version: 2,
  audio_url: "mock", status: "published", created_by: "artist-" + i,
  created_at: new Date(Date.UTC(2026,0,24-i)).toISOString(),
}));
const scores = tracks.map(({id}) => ({
  track_id: id, rating_count: id === 1 ? 12 : 0, average_score: id === 1 ? 9 : 7,
  play_count: 2, unique_listener_count: 2, comment_count: 1, playlist_add_count: 1,
  impression_count: id > 18 ? 0 : 100 + id, recommendation_score: 10 - id / 10,
  bayesian_quality_score: id === 1 ? 9 : 7, engagement_score: 3, freshness_score: id === 2 ? 10 : 1,
  discovery_boost_score: id > 18 ? 5 : 1, exploration_score: id > 18 ? 10 : 1,
}));
let failStats = false;
let browser;
try {
  for (let i=0; i<60; i++) {
    if (server.exitCode !== null) throw new Error("Test server failed");
    if (await fetch(origin + "/login").then(r => r.ok).catch(() => false)) break;
    await wait(250);
  }
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge", headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(8000);
  const errors = [];
  const signals = [];
  page.on("pageerror", error => { errors.push(error.message); console.error(error.message); });
  await page.route("**/*", async route => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith("/rest/v1/")) {
      const name = url.pathname.split("/").pop();
      const id = url.searchParams.get("id") ?? "";
      let json = [];
      if (name === "track_recommendation_scores") {
        if (failStats) return route.fulfill({ status: 403, json: { message: "unavailable" } });
        json = scores;
      }
      if (name === "tracks") {
        if (id.startsWith("eq.")) json = tracks.find(t => t.id === Number(id.slice(3))) ?? null;
        else if (id.startsWith("in.")) json = tracks.filter(t => id.slice(4, -1).split(",").includes(String(t.id)));
        else json = id ? [] : tracks;
      }
      return route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
    }
    if (url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/media/")) {
      const body = silence(30);
      const start = Number(req.headers().range?.match(/bytes=(\d+)/)?.[1] ?? 0);
      return route.fulfill({ status: 206, body: body.subarray(start), contentType: "audio/wav",
        headers: { "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${body.length-1}/${body.length}` } });
    }
    if (url.pathname === "/api/signals") {
      const payload = req.postDataJSON();
      signals.push(payload);
      return route.fulfill({ json: payload.type === "start" ? { session: "fixture" } :
        { effective: false, complete: false, eligible: false } });
    }
    return route.continue();
  });

  await page.goto(origin);
  const cards = page.locator("article[data-impression]");
  await cards.last().waitFor({ state: "attached" });
  assert.equal(await cards.count(), 24);
  const last = Number(await cards.last().getAttribute("data-impression"));
  const seen = () => signals.flatMap(s => s.ids || []);
  assert.equal(seen().includes(last), false);
  await cards.last().scrollIntoViewIfNeeded();
  await wait(300);
  assert.equal(seen().includes(last), false);
  await wait(1200);
  assert.equal(seen().filter(id => id === last).length, 1);
  assert.ok(seen().length < 24);
  console.log("PASS homepage visibility, dwell time and batching");

  const audio = page.locator("audio");
  const bar = page.getByRole("complementary", { name: "全局播放器" });
  const button = (scope, name) => scope.getByRole("button", { name, exact: true });
  const playing = async id => page.waitForFunction(id => {
    const el = document.querySelector("audio");
    return el?.src.includes("/" + id + "/audio?") && !el.paused && el.currentTime > 0.05;
  }, id);
  const readOrder = () => cards.evaluateAll(nodes => nodes.map(n => Number(n.dataset.impression)));
  const initial = await readOrder();
  const slots = await cards.evaluateAll(nodes => nodes.flatMap((n, i) => n.dataset.exploration ? [i+1] : []));
  assert.deepEqual(slots, [4,9,14,19]);
  assert.ok(slots.every(position => initial[position-1] > 18));
  assert.match(await cards.nth(3).innerText(), /探索位/);
  const rules = page.getByRole("region", { name: "排序规则" });
  assert.equal(await rules.getByRole("listitem").count(), 5);
  assert.ok(await rules.getByText(/曝光较少的作品/).isVisible());
  assert.equal(await page.getByRole("region", { name: "精选与调频" }).locator("summary").count(), 0);
  await button(page,"新作").click();
  assert.ok(await rules.getByText("55%").isVisible());
  assert.equal((await readOrder())[0],2);
  assert.match(await cards.first().innerText(), /近 7 天发布/);
  await page.reload();
  await cards.first().waitFor();
  assert.equal(await button(page,"新作").getAttribute("aria-pressed"),"true");
  const editor = page.getByRole("group",{name:"定制推荐权重"});
  const slider = name => editor.getByRole("slider",{name,exact:true});
  const percentages = () => editor.getByRole("slider").evaluateAll(nodes => nodes.map(n=>n.valueAsNumber));
  await button(page,"定制").click();
  assert.ok(await page.getByRole("region", { name: "探索位规则" }).getByText(/曝光较少的作品/).isVisible());
  assert.deepEqual(await percentages(),[20,10,10,55,5]);
  await slider("评分质量").press("End");
  assert.deepEqual(await percentages(),[100,0,0,0,0]);
  assert.equal((await readOrder())[0],1);
  await slider("评分质量").press("ArrowLeft");
  assert.equal((await percentages())[0],99);
  await slider("评分质量").press("Home");
  assert.deepEqual(await percentages(),[0,13,12,69,6]);
  await slider("新鲜度").press("End");
  await page.reload();
  await editor.waitFor();
  assert.deepEqual(await percentages(),[0,0,0,100,0]);
  assert.equal((await readOrder())[0],2);
  await button(page,"综合").click();
  await button(page,"定制").click();
  assert.deepEqual(await percentages(),[0,0,0,100,0]);
  await button(editor,"恢复综合权重").click();
  assert.deepEqual(await percentages(),[45,20,15,10,10]);
  assert.deepEqual(await readOrder(),initial);
  assert.equal(await page.locator("article[data-exploration]").count(),4);
  await page.setViewportSize({width:360,height:800});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  const exploration = slider("探索");
  await exploration.scrollIntoViewIfNeeded();
  const { x, y, width, height } = await exploration.boundingBox();
  await page.mouse.move(x + width * 0.1, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 10 });
  await page.mouse.up();
  assert.ok((await percentages())[4] >= 48);
  assert.ok((await percentages())[4] <= 52);
  assert.equal((await percentages()).reduce((a,b)=>a+b),100);
  // Heavier exploration can promote all eligible songs before the later reserved slots.
  const promoted = await readOrder();
  assert.ok(promoted[0] > 18 && promoted[3] > 18);
  assert.equal(new Set(promoted).size,24);
  assert.equal(await cards.nth(3).getAttribute("data-exploration"),"true");
  await page.setViewportSize({width:1280,height:850});
  console.log("PASS custom tuning, keyboard limits, mobile input, reset and persisted weights");
  await button(page,"探索").click();
  assert.ok((await readOrder())[0] > 18);
  await button(page,"口碑").click();
  assert.equal((await readOrder())[0],1);
  await button(page,"综合").click();
  const order = await readOrder();
  assert.deepEqual(order,initial);
  await page.evaluate(() => scrollTo(0,0));
  if (process.env.PLAYER_SCREENSHOTS) {
    await page.screenshot({ path: ".local-archive/v022-home.png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: ".local-archive/v022-mobile.png" });
    await page.setViewportSize({ width: 1280, height: 850 });
  }
  console.log("PASS four tunings, persisted preference, fixed slots and recommendation evidence");
  await cards.first().locator(".music-track-play").click();
  await playing(order[0]);
  await button(page,"定制").click();
  await slider("新鲜度").press("End");
  assert.equal((await readOrder())[0],2);
  await playing(order[0]);
  await button(page,"综合").click();
  if (process.env.PLAYER_SCREENSHOTS) await page.screenshot({ path: ".local-archive/player-desktop.png" });
  await button(page,"新作").click();
  assert.equal((await readOrder())[0],2);
  await playing(order[0]);
  const first = await audio.elementHandle();
  assert.equal(await audio.count(), 1);
  await bar.getByRole("link").click();
  await page.locator(".track-player-toggle").waitFor();
  assert.ok(await first.evaluate(el => el === document.querySelector("audio") && !el.paused));
  assert.equal(signals.filter(s => s.type === "start").length,1);
  await button(bar, "下一首").click();
  await playing(order[1]);
  await button(bar, "上一首").click();
  await playing(order[0]);
  await audio.evaluate(el => { el.currentTime = 29.8; });
  await playing(order[1]);
  await button(bar, "暂停").click();
  const progress = bar.getByLabel("全局播放进度");
  await progress.click();
  await page.waitForFunction(() => document.querySelector("audio")?.currentTime >= 14);
  await bar.getByLabel("音量").fill("0.4");
  await button(bar, "播放模式，顺序播放").click();
  await button(bar, "打开播放队列").click();
  const queue = page.getByRole("dialog", { name: "播放队列" });
  await button(queue, "上移 Track " + order[1]).click();
  assert.match(await queue.locator("li").first().innerText(), new RegExp("Track " + order[1]));
  await button(queue, "移除 Track " + order[0]).click();
  assert.equal(await queue.locator("li").count(), 23);
  await page.keyboard.press("Escape");
  await page.reload();
  await page.waitForFunction(() => document.querySelector("audio")?.currentTime >= 14);
  assert.ok(await audio.evaluate(el => el.paused && el.volume === 0.4));
  await button(bar, "播放模式，列表循环").waitFor();
  console.log("PASS one audio across navigation, next/previous, ended, seek, queue edits and paused restore");

  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(await bar.getByLabel("音量").isVisible(), false);
  if (process.env.PLAYER_SCREENSHOTS) await page.screenshot({ path: ".local-archive/player-mobile-queue.png" });
  await button(page, "搜索歌曲或音乐人").click();
  await page.locator("#global-keyword").fill("ｍＯＯＮ");
  await page.locator("#global-keyword").press("Enter");
  await page.waitForURL(/keyword=/);
  await cards.first().waitFor();
  assert.equal(await cards.count(), 1);
  assert.equal(await page.locator("[data-exploration],.music-track-reason").count(),0);
  assert.equal(await cards.first().getAttribute("data-impression"), "1");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  await button(bar, "打开播放队列").click();
  assert.equal(await queue.getByLabel("音量").isVisible(), true);
  if (process.env.PLAYER_SCREENSHOTS) await page.screenshot({ path: ".local-archive/player-dialog.png" });
  await button(queue,"清空队列").click();
  await bar.waitFor({state:"detached"});
  await cards.first().locator(".music-track-add").click();
  await bar.waitFor();
  assert.equal(await audio.evaluate(el => el.paused), true);
  await cards.first().locator(".music-track-play").click();
  await playing(1);
  await bar.getByRole("link").click();
  await page.locator(".track-player-toggle").waitFor();
  assert.ok(await page.locator('a[href="/login?next=%2Ftracks%2F1"]').count() > 0);
  assert.equal(await audio.getAttribute("src"), "/api/media/1/audio?v=2");
  if (process.env.PLAYER_SCREENSHOTS) await page.screenshot({ path: ".local-archive/player-mobile.png" });
  await button(bar,"暂停").click();
  console.log("PASS mobile artist search, clear, append and login return link");
  await audio.evaluate(el => {
    Object.defineProperty(el, "played", { value: { length: 1, start: () => 98, end: () => 100 } });
    el.dispatchEvent(new Event("playing"));
    el.dispatchEvent(new Event("ended"));
  });
  await wait(500);
  assert.ok(signals.some(s => s.type === "start" && s.id === 1 && s.version === 2));
  assert.deepEqual(signals.filter(s => s.type === "progress").at(-1)?.ranges, [[98000,100000]]);
  assert.equal(await page.locator("#track-score-input").count(),0);
  console.log("PASS player forwards only played intervals and guest cannot rate");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/login");
  await page.getByRole("button", { name: /音乐人入口/ }).click();
  await page.getByRole("heading", { name: "音乐人登录 / 注册" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  let signupDestination;
  await page.route("**/auth/v1/signup**", route => {
    const request = route.request();
    const headers = { "access-control-allow-origin":"*", "access-control-allow-methods":"POST",
      "access-control-allow-headers":request.headers()["access-control-request-headers"] ?? "*" };
    if (request.method() === "OPTIONS") return route.fulfill({status:204,headers});
    signupDestination = new URL(request.url()).searchParams.get("redirect_to");
    return route.fulfill({headers,json:{ id:"test", identities:[] }});
  });
  await page.locator("#email").fill("test@example.com");
  await page.locator("#password").fill("local-only-fixture");
  await button(page,"注册账号").click();
  await page.getByText(/请查收注册验证邮件/).waitFor();
  assert.equal(signupDestination,origin+"/auth/callback?type=signup&next=%2Fupload");
  console.log("PASS open signup and artist confirmation redirect");
  await page.getByRole("link",{name:"内测反馈与使用规则"}).click();
  await page.getByRole("heading",{name:"内测反馈",exact:true}).waitFor();
  let submissions = 0;
  await page.route("**/api/feedback",route => {
    assert.deepEqual(route.request().postDataJSON(),{category:"bug",message:"账户登录遇到问题",contact:null});
    return route.fulfill({status:++submissions === 1 ? 429 : 204});
  });
  await page.locator("textarea").fill("账户登录遇到问题");
  await button(page,"提交反馈").click();
  await page.getByText(/提交较频繁/).waitFor();
  assert.equal(await page.locator("textarea").inputValue(),"账户登录遇到问题");
  await button(page,"提交反馈").click();
  await page.getByText(/反馈已送到/).waitFor();
  assert.equal(await page.locator("textarea").inputValue(),"");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.goto(origin+"/auth/verify#type=unknown");
  await button(page,"验证并继续").click();
  await page.getByText(/邮件链接不完整/).waitFor();
  console.log("PASS mobile feedback form, retry after rate limit and invalid link");
  failStats = true;
  await page.goto(origin);
  await page.getByText(/部分作品统计暂不可用/).waitFor();
  assert.equal(await cards.count(), 24);
  assert.equal(await page.locator("[data-exploration],.music-track-reason").count(),0);
  failStats = false;
  await button(page,"重试").click();
  await page.locator("[data-exploration]").first().waitFor();
  console.log("PASS missing stats do not imply zero exposure and can be retried");
  assert.deepEqual(errors, []);
  console.log("PASS mobile login and artist entry");
} finally {
  await browser?.close();
  server.kill();
}
