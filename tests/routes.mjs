// Contract tests use an isolated Next dev server with local-only Auth, Storage
// and PostgREST fixtures. Database permissions are exercised in database.test.mjs.
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";

const owner = "11111111-1111-4111-8111-111111111111";
const session = "22222222-2222-4222-8222-222222222222";
const calls = [];
const fixture = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;
  calls.push({ path, body: raw ? JSON.parse(raw) : null });
  res.setHeader("Content-Type", "application/json");
  const send = obj => res.end(JSON.stringify(obj));
  if (path === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
    return send({ access_token: "local-fixture-new", refresh_token: "local-refresh-new",
      expires_in: 3600, token_type: "bearer", user: { id: owner } });
  }
  if (path === "/auth/v1/user") {
    if (req.headers.authorization !== "Bearer local-fixture-new") res.statusCode = 401;
    return send({ id: owner });
  }
  if (path === "/rest/v1/tracks") {
    const id = url.searchParams.get("id");
    return send([{
      status: id === "eq.2" ? "blocked" : "published",
      audio_version: 1, created_by: owner, duration_ms: 100000,
      audio_url: "audio/" + (id === "eq.3" ? "different" : owner) + "/fixture.mp3",
    }]);
  }
  if (path === "/rest/v1/rpc/record_impressions") return res.end();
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
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fixture-public", SUPABASE_SERVICE_ROLE_KEY: "fixture-private",
    ADMIN_EMAILS: "", TRUSTED_CLIENT_IP_HEADER: "", NEXT_TELEMETRY_DISABLED: "1" },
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
  assert.equal(redirect.status,307);
  assert.match(redirect.headers.get("cache-control"), /no-store/);
  assert.equal(calls.at(-1).body.expiresIn,60);
  assert.equal((await media(2)).status,404);
  assert.equal((await media(3)).status,404);
  console.log("PASS short-lived media URL, blocked track and owner path checks");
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
} finally {
  server.kill();
  fixture.closeAllConnections();
  fixture.close();
}
