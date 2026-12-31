import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { schema } from "../scripts/schema.mjs";

const artist = "11111111-1111-4111-8111-111111111111";
const fan = "22222222-2222-4222-8222-222222222222";
const guest = "guest-key";
const bootstrap = `
  create role authenticated;
  create role anon;
  create role service_role bypassrls;
  create schema auth;
  create schema storage;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('test.uid',true),'')::uuid
  $$;
  create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects(bucket_id text, name text, owner_id text, owner uuid, metadata jsonb, primary key(bucket_id,name));
  alter table storage.objects enable row level security;
  grant usage on schema auth, storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated;
  insert into auth.users values ('${artist}'), ('${fan}');
`;

test("schema snapshot matches versioned migrations", () => {
  assert.equal(readFileSync("supabase/schema.sql", "utf8").replaceAll("\r\n","\n"), schema());
});

test("OSS cutover disables legacy writes and only verified owner assets can attach or retire", async t => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  const run = sql => db.exec(sql);
  const path = "audio/" + artist + "/";
  const login = "reset role; set test.uid = '" + artist + "'; set role authenticated;";
  const old = name => "insert into storage.objects(bucket_id,name,owner_id,metadata) values " +
    `('track-assets','${path}${name}.mp3','${artist}','{"size":10,"mimetype":"audio/mpeg"}')`;
  const attach = name => `insert into tracks(title,artist_name,audio_url,created_by,rights_confirmed)
    values ('Title','Artist','${path}${name}.mp3','${artist}',true)`;
  const receipt = `insert into oss_track_assets(path,owner_id,bytes,mime) values
    ('${path}oss-one.mp3','${artist}',12,'audio/mpeg'),('${path}oss-two.mp3','${artist}',21,'audio/mpeg')`;
  const retire = `update oss_track_assets set retired=true where path='${path}oss-one.mp3'`;
  await run(bootstrap);
  await run(schema());
  await run(login + "select public.enable_artist(); " + old("legacy"));
  await assert.rejects(run(receipt), /permission denied/);
  await assert.rejects(run("update track_storage_control set oss_only=true"), /permission denied/);
  const activate = readFileSync("deploy/activate-oss.sql","utf8");
  await run(attach("legacy"));
  await run("reset role");
  await assert.rejects(run(activate), /Incomplete OSS inventory/);
  await run("rollback");
  await run("delete from tracks");
  await run(activate);
  await run(schema());
  await run(login);
  await assert.rejects(run(old("late")), /row-level security/);
  await assert.rejects(run(attach("legacy")), /Invalid/);
  await assert.rejects(run(attach("oss-one")), /Invalid/);
  await run("reset role; set role service_role; " + receipt);
  await run(login + attach("oss-one"));
  await assert.rejects(run(attach("oss-one")), /Invalid/);
  await assert.rejects(run(retire), /permission denied/);
  await run("reset role; set role service_role;");
  await assert.rejects(run(retire), /referenced/);
  await run(login + `update tracks set audio_url='${path}oss-two.mp3'`);
  const { rows } = await db.query("select audio_version, audio_file_size, duration_ms from tracks");
  assert.deepEqual(rows,[{audio_version:2, audio_file_size:21, duration_ms:null}]);
  await run("reset role; set role service_role; " + retire);
  await run(login);
  await assert.rejects(run(attach("oss-one")), /Invalid/);
});

test("PostgreSQL access rules, event ingestion and ranking", async t => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  const run = sql => db.exec(sql);
  const value = async sql => Object.values((await db.query(sql)).rows[0])[0];
  const as = (role = "postgres", id = "") => run(`reset role; set test.uid = '${id}'; set role ${role};`);
  const denied = sql => assert.rejects(run(sql), /permission denied|row-level security|before rating|Invalid|unavailable|expired|Rate limited/);
  const asset = (user, filename, type = "audio/mpeg", size = 123) => `insert into storage.objects
    (bucket_id,name,owner_id,metadata) values ('track-assets','${filename}','${user}',
      '{"mimetype":"${type}","size":${size}}')`;
  await run(bootstrap);
  await run(schema());
  // Simulate default hosted grants before replaying the snapshot.
  await run("grant all on track_play_stats, track_recommendation_scores to anon, authenticated");
  await run(schema());
  await t.test("public stats expose read-only aggregates", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const view of ["track_play_stats", "track_recommendation_scores"]) {
        assert.equal(await value(`select has_table_privilege('${role}','${view}','select')`), true);
        assert.equal(await value(`select has_table_privilege('${role}','${view}','insert,update,delete')`), false);
      }
    }
  });

  await t.test("feedback is private and limited, including anonymous submissions", async () => {
    const send = "select public.submit_beta_feedback('sample',null,'bug','example',null)";
    for (const role of ["anon","authenticated"]) {
      await as(role, fan);
      await denied("select * from public.beta_feedback");
      await denied("insert into public.beta_feedback(category,message) values ('bug','example')");
      await denied(send);
    }
    await as("service_role");
    await run(send);
    await run(send);
    await denied(send);
    for (let i=0; i<10; i++) await run(send.replace("sample","guest"+i));
    await denied(send.replace("sample","one-more"));
    assert.equal(await value("select count(*)::int from public.beta_feedback"),12);
    await as();
  });

  await t.test("listener registration, explicit activation and restricted uploads", async () => {
    await as("authenticated", fan);
    await denied(`insert into public.profiles(user_id,role) values ('${fan}','artist')`);
    await run(`insert into public.profiles(user_id) values ('${fan}')`);
    await denied("update public.profiles set role='artist'");
    await denied(`insert into artist_pages(artist_id,name) values ('${fan}','Listener')`);
    await denied(asset(fan, `audio/${fan}/clip.mp3`));
    await as("authenticated", artist);
    await run("select public.enable_artist()");
    await denied(asset(artist, `audio/${fan}/clip.mp3`));
    await denied(asset(artist, `audio/${artist}/clip.exe`));
    await run(asset(artist, `audio/${artist}/one.mp3`));
    await run(asset(artist, `audio/${artist}/two.mp3`));
    await run(asset(artist, `covers/${artist}/large.png`, "image/png", 5242881));
    await run(`insert into public.tracks(title, artist_name, audio_url, created_by, rights_confirmed)
      values ('Track','Artist','audio/${artist}/one.mp3','${artist}',true)`);
    await denied(`update public.tracks set cover_url='covers/${artist}/large.png'`);
    await denied("update public.tracks set duration_ms=1");
    await run(`delete from storage.objects where name='audio/${artist}/one.mp3'`);
    assert.equal(await value("select count(*) from storage.objects"), 2);
    await as();
    assert.equal(await value("select count(*) from storage.objects"), 3);
    await as("anon");
    assert.equal(await value("select count(*) from storage.objects"), 0);
    await as();
    await run("update public.tracks set duration_ms=100000");
    assert.equal(await value("select public from storage.buckets"), false);
  });

  await t.test("comments and moderation belong to different principals", async () => {
    await as("authenticated", fan);
    await run(`insert into public.track_comments(track_id,user_id,content) values (1,'${fan}','Nice')`);
    await run("update public.track_comments set content='Thanks'");
    await denied("update public.track_comments set moderation_status='approved'");
    await as();
    await run("update public.track_comments set status='hidden'");
    await as("authenticated", fan);
    await denied("update public.track_comments set status='visible'");
    assert.equal(await value("select count(*) from public.track_comments"), 0);
    await run("update public.tracks set status='draft' where id=1");
    assert.equal(await value("select status from public.tracks"),"published");
  });

  const start = (actor, user) => value(`select public.start_playback('${actor}',${user ? "'" + user + "'" : "null"},1,1)`);
  const report = (actor, session, ranges) => value(`select public.report_playback('${actor}','${session}','${JSON.stringify(ranges)}')`);
  const elapse = async () => {
    await as();
    await run("update public.playback_sessions set started_at = now()-interval '105 seconds'");
    await as("service_role");
  };
  const heartbeat = async (actor, session, ranges) => {
    await as();
    await run("update public.playback_sessions set last_report_at = now()-interval '15 seconds'");
    await as("service_role");
    return report(actor,session,ranges);
  };
  const listen = async (actor, session, ranges) => {
    let result;
    for (let i=0; i<7; i++) result = await heartbeat(actor,session,ranges);
    return result;
  };
  await t.test("deny direct writes, guest plays and impressions never affect rank", async () => {
    for (const role of ["anon","authenticated"]) {
      await as(role, role === "anon" ? "" : fan);
      for (const table of ["track_impressions","track_play_events","track_listens","track_ratings","playback_sessions"]) {
        await denied("insert into public." + table + " default values");
      }
      await denied("select public.start_playback('actor',null,1,1)");
    }
    await denied("select public.rate_track(1,1,8)");
    await as("service_role");
    const session = await start(guest,null);
    await elapse();
    assert.equal((await report(guest,session,[[0,100000]])).effective,false);
    assert.equal((await listen(guest,session,[[0,100000]])).eligible,false);
    await run(`select public.record_impressions('${guest}',null,array[1]::bigint[],'home')`);
    await as("anon");
    assert.equal(await value("select play_count from track_play_stats"),1);
    assert.equal(await value("select play_count + impression_count from track_recommendation_scores"),0);
  });
  await t.test("real elapsed time, skipped and repeated segments, dedup and versioned ratings", async () => {
    await as("service_role");
    const s = await start(fan,fan);
    assert.equal((await report(fan,s,[[0,100000]])).effective,false);
    await elapse();
    assert.equal((await report(fan,s,[[99000,100000]])).eligible,false);
    assert.equal((await listen(fan,s,[[0,45000],[1000,45000],[90000,100000]])).eligible,false);
    assert.equal((await listen(fan,s,[[0,45000],[55000,100000]])).eligible,true);
    const again = await start(fan,fan);
    await elapse();
    assert.equal((await listen(fan,again,[[0,100000]])).eligible,true);
    for (let i=0; i<2; i++) await run(`select public.record_impressions('${fan}','${fan}',array[1,1]::bigint[],'home')`);
    await as("authenticated",fan);
    await run("select public.enable_artist(); select public.rate_track(1,1,7.5); select public.rate_track(1,1,8)");
    await denied("select public.rate_track(1,1,10.1)");
    assert.equal(await value("select count(*) from track_listens"),1);
    assert.equal(await value("select play_count from track_play_stats"),2);
    assert.deepEqual((await db.query("select play_count,impression_count,rating_count from track_recommendation_scores")).rows[0],
      { play_count:1, impression_count:1, rating_count:1 });
    await as("authenticated",artist);
    await denied("select public.rate_track(1,1,10)");
    await run(`update public.tracks set audio_url='audio/${artist}/two.mp3'`);
    assert.equal(await value("select audio_version from tracks"),2);
    assert.equal(await value("select duration_ms from tracks"),null);
    await as("authenticated",fan);
    assert.equal(await value("select count(*) from track_ratings"),0);
    await denied("select public.rate_track(1,2,8)");
    await as("service_role");
    await denied(`select public.report_playback('${fan}','${again}','[[0,100000]]')`);
  });
  await t.test("short works, owner exclusion, explicit version and quota enforcement", async () => {
    await as();
    await run("update public.tracks set duration_ms = 10000");
    await as("service_role");
    const session = await value(`select public.start_playback('owner','${artist}',1,2)`);
    await elapse();
    assert.equal((await report("owner",session,[[0,10000]])).eligible,false);
    const second = await value(`select public.start_playback('fan','${fan}',1,2)`);
    await elapse();
    assert.equal((await report("fan",second,[[0,8999]])).effective,false);
    assert.equal((await heartbeat("fan",second,[[0,9000]])).eligible,true);
    await as("authenticated",fan);
    assert.equal(await value("select play_count from track_play_stats"),1);
    await denied("select public.rate_track(1,1,8)");
    await run("select public.rate_track(1,2,6)");
    await as();
    assert.equal(await value("select count(*) from track_ratings"),2);
    await as("service_role");
    const batch = "select public.record_impressions('burst',null,array_fill(1::bigint,array[40]),'home')";
    await run([batch,batch,batch].join(";"));
    await denied(batch);
  });
  await t.test("artist publishes their own page, followers stay private and unpublishing clears a pick", async () => {
    const picture = artist + "/avatar-" + fan + ".jpg";
    await as("authenticated", fan);
    await denied(`insert into artist_pages(artist_id,name) values ('${artist}','Other')`);
    await as("authenticated", artist);
    await denied(`insert into artist_pages(artist_id,name,avatar) values ('${artist}','Band','${picture}')`);
    await run(`insert into storage.objects(bucket_id,name,owner_id,metadata)
      values ('artist-images','${picture}','${artist}','{"size":99,"mimetype":"image/jpeg"}')`);
    const images = "select count(*) from storage.objects where bucket_id='artist-images'";
    await as("anon");
    assert.equal(await value(images),0);
    await as("authenticated", artist);
    await run(`insert into artist_pages(artist_id,name,avatar,pinned_id,note)
      values ('${artist}','Band','${picture}',1,'My pick')`);
    await run("update artist_pages set city='杭州'");
    await run("delete from storage.objects where bucket_id='artist-images'");
    await as("anon");
    assert.equal(await value(images),1);
    assert.equal(await value("select city from artist_pages"),"杭州");
    await denied("select * from followed_artists");
    await denied("select * from artist_follows");
    await as("authenticated",fan);
    await run("update artist_pages set name='Other'; delete from artist_pages");
    await run(`insert into artist_follows(listener_id,artist_id) values ('${fan}','${artist}')`);
    assert.equal(await value("select name from followed_artists"),"Band");
    await denied(`insert into artist_pages(artist_id,name,pinned_id) values ('${fan}','Other',1)`);
    await as("authenticated",artist);
    assert.equal(await value("select count(*) from artist_follows"),0);
    await run("update tracks set status='draft'");
    await denied("update artist_pages set pinned_id=1");
    await as("authenticated",fan);
    assert.equal(await value("select track_id from followed_artists"),null);
    assert.equal(await value("select pinned_id is null and note='' from artist_pages"),true);
    await run("delete from artist_follows");
    await as("authenticated",artist);
    await run("update tracks set status='published'; update artist_pages set pinned_id=1, note='again'");
    await as("service_role");
    await run("update tracks set status='blocked'");
    assert.equal(await value("select pinned_id is null and note='' from artist_pages"),true);
    await run("update tracks set status='draft'");
    await as("authenticated",artist);
    await run("delete from artist_pages; update tracks set status='published'");
    await as("anon");
    assert.equal(await value(images),0);
  });
  await t.test("platform block, owner cannot undo and guest cannot see it", async () => {
    await as("service_role");
    await run("update tracks set status='blocked'");
    await as("authenticated",artist);
    await run("update tracks set status='published' where id=1");
    assert.equal(await value("select status from tracks"),"blocked");
    await denied(`insert into public.tracks(title, artist_name, audio_url, created_by, rights_confirmed)
      values ('Duplicate','Artist','audio/${artist}/two.mp3','${artist}',true)`);
    await as("anon");
    assert.equal(await value("select count(*) from tracks"),0);
    await as("service_role");
    await run("update tracks set status='draft'");
    await as("authenticated",artist);
    await run("update tracks set status='published'");
    assert.equal(await value("select status from tracks"),"published");
    await as("service_role");
    await denied("select public.record_impressions('many',null,array_fill(1::bigint,array[41]),'home')");
  });
  await t.test("deleting a pick clears the note and preserves the artist page", async () => {
    await as("authenticated",artist);
    await run(`insert into artist_pages(artist_id,name,pinned_id,note) values ('${artist}','Band',1,'My pick')`);
    await run("delete from tracks where id=1");
    await as("anon");
    assert.equal(await value("select pinned_id is null and note='' and name='Band' from artist_pages"), true);
  });
});

test("upgrade 1d1e840 without deleting existing tracks, assets or user history", async t => {
  const db = new PGlite({ extensions: { pgcrypto } });
  t.after(() => db.close());
  await db.exec(bootstrap);
  const old = process.env.MUSICSEULE_UPGRADE_REF;
  const baseline = old
    ? execFileSync("git", ["show", old + ":supabase/schema.sql"], { encoding: "utf8" })
    : readFileSync("supabase/migrations/20261224000000_baseline.sql", "utf8");
  await db.exec(baseline);
  await db.exec(`
    insert into public.profiles(user_id, role) values ('${artist}','artist');
    insert into public.tracks(title, artist_name, audio_url, created_by, rights_confirmed)
    values ('Legacy','Artist','https://example.invalid/storage/v1/object/public/track-assets/audio/${artist}/one.mp3','${artist}',true);
    insert into public.track_listens(track_id,user_id) values (1,'${fan}');
    insert into public.track_ratings(track_id,user_id,score) values (1,'${fan}',9);
    insert into public.track_play_events(track_id,user_id) values (1,'${fan}');
    insert into public.track_impressions(track_id,user_id) values (1,'${fan}');
    insert into storage.objects(bucket_id,name,owner_id) values ('track-assets','audio/${artist}/one.mp3','${artist}');
  `);
  const upgrade = schema().slice(schema().indexOf("-- 20261225000100"));
  await db.exec("begin;\n" + upgrade);
  await db.exec(schema());
  for (const table of ["tracks", "track_ratings", "track_listens", "track_play_events", "track_impressions", "storage.objects"]) {
    assert.equal((await db.query("select count(*) from " + table)).rows[0].count, 1);
  }
  await db.exec(`set test.uid = '${fan}'; set role authenticated;`);
  const { rows } = await db.query("select rating_count, play_count, impression_count from track_recommendation_scores");
  assert.deepEqual(rows,[{ rating_count:0, play_count:0, impression_count:0 }]);
  await assert.rejects(db.exec("select public.rate_track(1,1,10)"),/before rating/);
});
