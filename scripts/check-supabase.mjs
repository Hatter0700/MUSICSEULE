// Read-only preflight. Never print credentials, file names, user or track data.
import { createClient } from "@supabase/supabase-js";

const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
  SUPABASE_SERVICE_ROLE_KEY: secret } = process.env;
if (!url || !key || !secret) throw new Error("Missing Supabase configuration");
const options = { auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (url, init) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(15000) }) } };
const guest = createClient(url, key, options);
const service = createClient(url, secret, options);
function check(label, ok, info = "") {
  console.log(ok ? "PASS" : "FAIL", label, info);
  if (!ok) process.exitCode = 1;
}

const auth = await fetch(url + "/auth/v1/settings", {
  headers: { apikey: key }, redirect: "error", signal: AbortSignal.timeout(15000),
});
check("Auth settings", auth.ok, auth.status);
const settings = await auth.json();
check("open email signups", settings.disable_signup === false && settings.external?.email === true);
check("confirmation required", settings.mailer_autoconfirm === false);
const ids = (process.env.ADMIN_USER_IDS ?? "").split(",").map(value => value.trim()).filter(Boolean);
const validIds = ids.filter(id => /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id));
check("admin UIDs configured", ids.length > 0 && ids.length === validIds.length);
for (const id of validIds) {
  const { data, error } = await service.auth.admin.getUserById(id);
  check("confirmed admin account", !error && Boolean(data.user?.email_confirmed_at) && !data.user?.is_anonymous);
}
const privateFeedback = await guest.from("beta_feedback").select("id").limit(0);
const mode = await service.from("track_storage_control").select("oss_only").single();
check("media mode matches database", mode.data?.oss_only === (process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss"));
const privateAssets = await guest.from("oss_track_assets").select("path").limit(0);
check("private OSS metadata", privateAssets.error?.code === "42501");
check("private feedback", privateFeedback.error?.code === "42501");
const privateFollows = await guest.from("artist_follows").select("artist_id").limit(0);
check("private artist follows", privateFollows.error?.code === "42501");
const { data: images } = await service.storage.getBucket("artist-images");
check("artist images", images?.public === false && images.file_size_limit === 2097152 &&
  images.allowed_mime_types?.join() === "image/jpeg");
for (const [client, table, columns] of [
  [guest,"artist_pages","artist_id,name,city,bio,genres,website,theme,avatar,banner,pinned_id,note"],
  [guest,"tracks","id,title,artist_name,status"],
  [guest,"track_play_stats","track_id,play_count,unique_listener_count"],
  [guest,"track_recommendation_scores","track_id,recommendation_score"],
  [guest,"tracks","id,audio_version,duration_ms"],
  [service,"track_impressions","actor,verified"],
  [service,"track_play_events","actor,audio_version"],
  [service,"track_listens","audio_version"],
  [service,"track_ratings","audio_version"],
  [service,"playback_sessions","id,covered_ms,last_report_at"],
  [service,"signal_limits","kind,minute"],
  [service,"oss_track_assets","path,owner_id,bytes,mime,retired"],
  [service,"beta_feedback","id,created_at,category,message,contact,resolved_at"],
]) {
  const { error } = await client.from(table).select(columns).limit(0);
  check(table + "(" + columns + ")", !error, error?.code ?? "");
}
const { data: bucket } = await service.storage.getBucket("track-assets");
check("private bucket", bucket?.public === false);
check("file limit and MIME whitelist", bucket?.file_size_limit === 52428800 &&
  bucket?.allowed_mime_types?.includes("audio/mpeg") && bucket.allowed_mime_types.includes("image/jpeg"));
let total = 0, invalid = 0, missingRights = 0;
for (let offset = 0; ; offset += 100) {
  const { data, error } = await service.from("tracks").select("id,created_by,audio_url,cover_url,rights_confirmed")
    .order("id").range(offset,offset + 99);
  if (error) { check("inspect legacy paths", false, error.code); break; }
  for (const row of data) {
    total++;
    if (!row.rights_confirmed) missingRights++;
    for (const [folder, value] of [["audio",row.audio_url],["covers",row.cover_url]]) {
      if (folder === "covers" && !value) continue;
      const path = value?.split("/storage/v1/object/public/track-assets/").pop() || "";
      const prefix = folder + "/" + row.created_by + "/";
      if (!path.startsWith(prefix) || !/^[a-z0-9_-][a-z0-9_.-]*$/i.test(path.slice(prefix.length))) invalid++;
    }
  }
  if (data.length < 100) break;
}
check("legacy path compatibility", !invalid, { tracks: total, invalid });
check("rights confirmation", !missingRights, { missingRights });
