// Run after next build. All browser data and media requests are intercepted.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { chromium } from "playwright-core";

const port = 31872;
const origin = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  windowsHide: true, stdio: "inherit",
});
const tracks = Array.from({ length: 24 }, (_, i) => ({
  id: i+1, title: "Track " + (i+1), artist_name: "Artist", audio_version: 2,
  audio_url: "mock", status: "published", created_by: "artist-" + i,
  created_at: new Date(Date.UTC(2026,0,24-i)).toISOString(),
}));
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
      const json = name === "tracks" ? (url.searchParams.get("id") === "eq.1" ? tracks[0] : url.searchParams.has("id") ? [] : tracks) : [];
      return route.fulfill({ json, headers: { "Access-Control-Allow-Origin": "*" } });
    }
    if (url.origin !== origin || url.pathname.startsWith("/api/media/")) return route.abort();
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

  await page.goto(origin + "/tracks/1");
  const audio = page.locator(".track-player-audio");
  await audio.waitFor({ state: "attached" });
  assert.equal(await audio.getAttribute("src"), "/api/media/1/audio?v=2");
  await audio.evaluate(el => {
    Object.defineProperty(el, "played", { value: { length: 1, start: () => 98, end: () => 100 } });
    el.dispatchEvent(new Event("playing"));
    el.dispatchEvent(new Event("ended"));
  });
  await wait(500);
  assert.ok(signals.some(s => s.type === "start" && s.id === 1 && s.version === 2));
  assert.deepEqual(signals.find(s => s.type === "progress")?.ranges, [[98000,100000]]);
  assert.equal(await page.locator("#track-score-input").count(),0);
  console.log("PASS player forwards only played intervals and guest cannot rate");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/login");
  await page.getByRole("button", { name: /音乐人入口/ }).click();
  await page.getByRole("heading", { name: "音乐人登录 / 注册" }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
  assert.deepEqual(errors, []);
  console.log("PASS mobile login and artist entry");
} finally {
  await browser?.close();
  server.kill();
}
