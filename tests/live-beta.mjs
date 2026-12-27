// Explicit opt-in. Use a dedicated test project, never a production project.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as wait } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright-core";

const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  SUPABASE_SERVICE_ROLE_KEY: secret } = process.env;
if (!url || !key || !secret || new URL(url).hostname !== process.env.MUSICSEULE_TEST_HOST) {
  throw Error("Set MUSICSEULE_TEST_HOST to the exact hostname of the test project.");
}
const auth = { persistSession: false, autoRefreshToken: false };
const service = createClient(url, secret, { auth });
const guest = createClient(url, key, { auth });
const origin = "http://127.0.0.1:31883";
const message = "Temporary feedback " + randomUUID();
const email = "beta-" + randomUUID() + "@example.com";
const password = randomUUID() + "a!9B";
const users = [];
let server, browser, stage;
function step(name) { stage = name; console.log(name); }
async function ok(query) {
  const { data, error } = await query;
  if (error) throw Error(error.code || error.name);
  return data;
}
function link(data, type) {
  const hash = data.properties.hashed_token;
  assert.ok(hash);
  return origin + "/auth/verify#type=" + type + "&token_hash=" + encodeURIComponent(hash) + "&next=%2Fbeta";
}
try {
  step("Start isolated test accounts without sending email");
  const signup = await ok(service.auth.admin.generateLink({ type: "signup", email, password }));
  users.push(signup.user.id);
  const moderator = await ok(service.auth.admin.createUser({
    email: "beta-" + randomUUID() + "@example.com", password, email_confirm: true,
  }));
  users.push(moderator.user.id);
  const before = await guest.auth.signInWithPassword({ email, password });
  assert.equal(before.error?.code, "email_not_confirmed");
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","31883"], {
    stdio: "ignore", windowsHide: true,
    env: { ...process.env, ADMIN_USER_IDS: moderator.user.id, ADMIN_EMAILS: email },
  });
  for (let i=0; i<80; i++) {
    if (server.exitCode !== null) throw Error("server failed");
    if (await fetch(origin+"/login").then(r=>r.ok).catch(()=>false)) break;
    await wait(250);
  }
  browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "msedge" });
  const page = await browser.newPage({ viewport: { width:390, height:844 } });
  page.on("framenavigated",f=>{if (f === page.mainFrame()) console.log("page",new URL(f.url()).pathname);});
  page.setDefaultTimeout(25000);
  page.on("response",response=>{
    const path = new URL(response.url()).pathname;
    if (path === "/api/feedback" || path === "/auth/v1/verify") console.log(path,response.status());
  });
  page.on("pageerror",error=>console.log("page exception",error.name));
  await page.route("**/api/signals", r => r.fulfill({ status:204 }));
  const verify = async url => {
    await page.goto(url);
    await page.getByRole("button",{name:"验证并继续"}).click();
  };
  step("Anonymous feedback, authenticated table isolation");
  await page.goto(origin + "/beta");
  await page.getByRole("navigation").getByRole("link",{name:/登录/}).waitFor();
  await page.screenshot({path:".local-archive/beta-mobile.png"});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await page.locator("textarea").fill(message);
  await page.getByRole("button",{name:"提交反馈"}).click();
  await page.getByText(/反馈已送到/).waitFor({timeout:12000});
  const row = await ok(service.from("beta_feedback").select("user_id").eq("message", message).single());
  assert.equal(row.user_id,null);
  step("Confirm email and reject reused link");
  const initial = link(signup,"signup");
  await verify(initial);
  step("Navigate to feedback after email confirmation");
  await page.waitForURL(origin+"/beta");
  step("Check session and deny an unlisted UID");
  await page.getByRole("button",{name:"账户菜单"}).waitFor();
  assert.equal((await page.request.get(origin+"/api/viewer/admin").then(r=>r.json())).adminId,null);
  await ok(guest.auth.signInWithPassword({email,password}));
  assert.equal((await guest.from("beta_feedback").select("id").limit(0)).error?.code,"42501");
  await page.goto(origin+"/admin");
  await page.getByText("当前账号没有后台访问权限").waitFor();
  step("Reject reused signup link");
  await verify(initial);
  await page.getByRole("alert").filter({hasText:/链接无效/}).waitFor();
  step("Password recovery, reject old password and accept new one");
  await page.context().clearCookies();
  const recovery = await ok(service.auth.admin.generateLink({ type:"recovery", email }));
  await verify(link(recovery,"recovery"));
  await page.waitForURL(/\/reset-password/);
  const replacement = randomUUID()+"Aa8!";
  await page.locator("#new-password").fill(replacement);
  await page.locator("#confirm-password").fill(replacement);
  await page.getByRole("button",{name:"更新密码"}).click();
  await page.waitForURL(/\/login\?passwordUpdated=1/);
  assert.ok((await guest.auth.signInWithPassword({email,password})).error);
  await ok(guest.auth.signInWithPassword({ email,password:replacement }));
  step("UID-based moderation and resolution");
  await page.goto(origin+"/login?next=%2Fadmin");
  await page.locator("#email").fill(moderator.user.email);
  await page.locator("#password").fill(password);
  await page.locator(".action-group button").first().click();
  await page.waitForURL(origin+"/admin");
  await page.locator(".admin-feedback summary").click();
  const article = page.locator(".admin-feedback article").filter({hasText:message});
  await article.getByRole("button",{name:"标为已处理"}).click();
  await article.waitFor({state:"detached"});
  assert.ok((await ok(service.from("beta_feedback").select("resolved_at").eq("message",message).single())).resolved_at);
  console.log("PASS real email tokens, password recovery, access separation and feedback");
} catch (err) {
  console.error("FAIL",stage,err.name, /^[a-z0-9_]+$/.test(err.message) ? err.message :
    err.message.split("\n").filter(line=>line.includes("waiting for") && !line.includes("http")).map(line=>line.slice(0,110)).slice(0,1));
  process.exitCode = 1;
} finally {
  await browser?.close();
  server?.kill();
  async function clean(query) {
    try { await ok(query); } catch { console.error("cleanup failed"); process.exitCode = 1; }
  }
  await clean(service.from("beta_feedback").delete().eq("message",message));
  for (const uid of users) await clean(service.auth.admin.deleteUser(uid));
  console.log("Cleanup finished",users.length,"temporary accounts");
}
