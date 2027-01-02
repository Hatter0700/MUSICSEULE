// Contract tests use an isolated Next dev server with local-only Auth, Storage
// and PostgREST fixtures. Database permissions are exercised in database.test.mjs.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const oss = process.argv.includes("--oss");
const external = oss && process.argv.includes("--external");

const owner = "11111111-1111-4111-8111-111111111111";
const session = "22222222-2222-4222-8222-222222222222";
const calls = [];
let fixtureUser = { id: owner, email: "legacy@example.com" };
const fixture = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;
  calls.push({ path, body: raw ? JSON.parse(raw) : null });
  res.setHeader("Content-Type", "application/json");
  const send = obj => res.end(JSON.stringify(obj));
  if (path === "/auth/v1/token" && ["refresh_token","pkce"].includes(url.searchParams.get("grant_type"))) {
    return send({ access_token: "local-fixture-new", refresh_token: "local-refresh-new",
      expires_in: 3600, token_type: "bearer", user: { id: owner } });
  }
  if (path === "/auth/v1/user") {
    if (req.headers.authorization !== "Bearer local-fixture-new") res.statusCode = 401;
    return send(fixtureUser);
  }
  if (path === "/rest/v1/profiles") return send([{ role: "artist" }]);
  if (path === "/rest/v1/track_storage_control") return send({ oss_only: true });
  if (path === "/rest/v1/oss_track_assets") {
    if (req.method === "PATCH") return send({ path: url.searchParams.get("path").slice(3) });
    return res.end();
  }
  if (path === "/rest/v1/tracks") {
    const id = url.searchParams.get("id");
    return send([{
      status: id === "eq.2" ? "blocked" : id === "eq.4" ? "draft" : "published",
      audio_version: 1, created_by: owner, duration_ms: id === "eq.5" ? null : 100000,
      audio_url: "audio/" + (id === "eq.3" ? "different" : owner) + (id === "eq.5" ? "/fixture.wav" : "/fixture.mp3"),
      cover_url: "covers/" + owner + "/fixture.jpg",
    }]);
  }
  if (path === "/rest/v1/rpc/record_impressions") return res.end();
  if (path === "/rest/v1/rpc/submit_beta_feedback") {
    if (calls.at(-1).body.p_message === "throttle") {
      res.statusCode = 400;
      return send({ code: "P0429" });
    }
    return res.end();
  }
  if (path === "/rest/v1/rpc/start_playback") return send(session);
  if (path === "/rest/v1/rpc/report_playback") return send({ eligible: false });
  if (path === "/storage/v1/object/sign/track-assets/audio/" + owner + "/fixture.mp3") {
    return send({ signedURL: "/object/sign/fixture" });
  }
  res.statusCode = 404;
  send({ error: "unexpected route" });
});
await new Promise(resolve => fixture.listen(0, "127.0.0.1", resolve));
const base = "http://127.0.0.1:31873";
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-H", "127.0.0.1", "-p", "31873"], {
  windowsHide: true, stdio: "inherit",
  env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:" + fixture.address().port,
    NEXT_PUBLIC_TRACK_STORAGE: oss ? "oss" : "supabase", OSS_BUCKET: "musicseule-test",
    OSS_AUTH_MODE: external ? "ram" : "ecs",
    OSS_ACCESS_KEY_ID: external ? "external-fixture" : "", OSS_ACCESS_KEY_SECRET: external ? "test-secret" : "",
    ...(oss && { NODE_OPTIONS: '--require="' + fileURLToPath(new URL("./oss-fixture.cjs", import.meta.url)).replaceAll("\\","/") + '"' }),
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-public", SUPABASE_SERVICE_ROLE_KEY: "fixture-private",
    ADMIN_USER_IDS: owner, ADMIN_EMAILS: "legacy@example.com", TRUSTED_CLIENT_IP_HEADER: "", NEXT_TELEMETRY_DISABLED: "1" },
});
const post = (body, cookie = "") => fetch(base + "/api/signals", {
  method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body),
});
try {
  for (let i=0; i<80; i++) {
    if (server.exitCode !== null) throw new Error("Test server failed");
    if (await fetch(base + "/api/viewer/admin").then(r => r.ok).catch(() => false)) break;
    await wait(250);
  }
  const impression = await post({ type: "impressions", ids: [1,1], source: "home", user_id: owner });
  assert.equal(impression.status,204);
  const cookie = impression.headers.get("set-cookie").split(";")[0];
  const identity = calls.at(-1).body;
  assert.equal(identity.p_user,null);
  assert.deepEqual(identity.p_tracks,[1]);
  assert.equal((await post({ type: "start", id: 1, version: 1 },cookie)).status,200);
  assert.equal((await post({ type: "progress", session, ranges: [[0,1000]] },cookie)).status,200);
  assert.equal(calls.at(-1).body.p_actor, identity.p_actor);
  assert.equal((await post({ type: "progress", session, ranges: [[5000,0]] },cookie)).status,400);
  console.log("PASS guest identity binding, duplicate IDs and progress validation");

  const media = id => fetch(base + "/api/media/" + id + "/audio?v=1", { redirect: "manual" });
  const redirect = await media(1);
  assert.equal(redirect.status,oss ? 200 : 307);
  assert.match(redirect.headers.get("cache-control"), /no-store/);
  if (oss) {
    assert.equal(redirect.headers.get("location"), null);
    assert.equal(await redirect.text(), "0123456789");
    const seek = await fetch(base+"/api/media/1/audio?v=1", {headers: {range:"bytes=2-5"}});
    assert.equal(seek.status,206);
    assert.equal(seek.headers.get("content-range"), "bytes 2-5/10");
    assert.equal(await seek.text(),"2345");
    const cover = await fetch(base+"/api/media/1/cover", {method:"HEAD"});
    assert.equal(cover.status,200);
    assert.equal(cover.headers.get("content-type"),"image/jpeg");
    assert.equal((await post({type:"start",id:5,version:1},cookie)).status,200);
    assert.equal(calls.at(-1).body.duration_ms,1000);
    assert.equal((await fetch(base+"/api/media/1/audio?v=2")).status,404);
  } else assert.equal(calls.at(-1).body.expiresIn,60);
  assert.equal((await media(2)).status,404);
  assert.equal((await media(3)).status,404);
  assert.equal((await media(4)).status,404);
  console.log("PASS media delivery, draft, blocked track and owner path checks");
  const expired = Buffer.from(JSON.stringify({
    access_token: "local-fixture-expired", refresh_token: "local-refresh-old", expires_at: 1,
    user: { id: owner },
  })).toString("base64url");
  const refreshed = await fetch(base + "/api/viewer/admin", {
    headers: { cookie: "sb-127-auth-token=base64-" + expired },
  });
  assert.equal(refreshed.status,200);
  assert.match(refreshed.headers.get("set-cookie"), /sb-127-auth-token=base64-/);
  assert.match(refreshed.headers.get("cache-control"), /no-store/);
  assert.equal(calls.filter(call => call.path === "/auth/v1/token").length, 1);
  assert.ok(calls.some(call => call.path === "/auth/v1/user"));
  console.log("PASS proxy refreshes once, forwards the new session and persists the cookie");
  assert.equal((await refreshed.json()).adminId, null);
  const freshCookie = refreshed.headers.get("set-cookie").split(";")[0];
  const adminId = async () => (await (await fetch(base+"/api/viewer/admin",{headers:{cookie:freshCookie}})).json()).adminId;
  fixtureUser.email_confirmed_at = new Date().toISOString();
  assert.equal(await adminId(),owner);
  assert.equal((await fetch(base+"/api/media/2/audio?v=1",{headers:{cookie:freshCookie},redirect:"manual"})).status,oss ? 200 : 307);
  if (oss) {
    const headers = {cookie:freshCookie,"content-type":"audio/mpeg","x-musicseule-asset":"1"};
    const upload = (body, extra = {}) => fetch(base+"/api/assets?folder=audio", {
      method:"POST", headers:{...headers, ...extra}, body,
    });
    assert.equal((await upload("invalid", {cookie:""})).status,401);
    assert.equal((await upload("invalid", {"x-musicseule-asset":""})).status,403);
    assert.equal((await upload("invalid")).status,415);
    const bytes = Buffer.alloc(11 * 1024 ** 2);
    bytes.write("ID3");
    const saved = await upload(bytes);
    assert.equal(saved.status,200);
    const { path } = await saved.json();
    assert.ok(path.startsWith("audio/" + owner + "/oss-"));
    assert.equal(calls.at(-1).body.bytes,bytes.length);
    assert.equal(calls.at(-1).body.path,path);
    const deleted = await fetch(base+"/api/assets",{method:"DELETE",headers,body:JSON.stringify([path])});
    assert.equal(deleted.status,204);
    console.log("PASS authenticated 11 MiB upload, type checks and cleanup");
  }
  fixtureUser = {...fixtureUser, id:session};
  assert.equal(await adminId(),null);
  assert.equal((await fetch(base+"/api/media/2/audio?v=1",{headers:{cookie:freshCookie}})).status,404);
  console.log("PASS only a confirmed, pinned UID may review unpublished media");

  const feedback = (data, headers={}) => fetch(base+"/api/feedback", {
    method:"POST", headers:{"content-type":"application/json",...headers}, body:JSON.stringify(data),
  });
  const sample = { category:"bug", message:"  playback error  ", user_id:owner, contact:"" };
  assert.equal((await feedback(sample,{"sec-fetch-site":"cross-site"})).status,403);
  assert.equal((await feedback({...sample,contact:"invalid"})).status,400);
  const sent = await feedback(sample);
  assert.equal(sent.status,204);
  assert.equal(calls.at(-1).body.p_user,null);
  assert.equal(calls.at(-1).body.p_message,"playback error");
  assert.equal(calls.at(-1).body.p_contact,null);
  const actor = calls.at(-1).body.p_actor;
  assert.equal((await feedback({...sample,message:"throttle"},{cookie:sent.headers.get("set-cookie").split(";")[0]})).status,429);
  assert.equal(calls.at(-1).body.p_actor,actor);
  console.log("PASS feedback validation, session identity and rate limit");

  const callback = query => fetch(base+"/auth/callback?"+query,{
    redirect:"manual", headers:{ cookie:"sb-127-auth-token-code-verifier=local-verifier" },
  });
  assert.equal((await callback("type=signup&error=expired&next=//outside")).headers.get("location"),"/login?authError=1");
  const verified = await callback("type=signup&code=test&next=%2Ftracks%2F7");
  assert.equal(verified.headers.get("location"),"/tracks/7");
  assert.match(verified.headers.get("set-cookie"),/sb-127-auth-token=base64-/);
  assert.match(verified.headers.get("cache-control"),/no-store/);
  assert.equal((await callback("type=recovery&code=test&next=https://unknown.invalid")).headers.get("location"),"/reset-password");
  console.log("PASS PKCE email callback, recovery, session cookie and redirect filtering");
} finally {
  server.kill();
  fixture.closeAllConnections();
  fixture.close();
}
