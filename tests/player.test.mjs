import test from "node:test";
import assert from "node:assert/strict";
import { returnPath, withReturn } from "../utils/navigation.ts";
import { nextIndex, parseQueue, restoredQueue } from "../utils/queue.ts";
import { matchesTrack, normalizeSearch } from "../utils/search.ts";

test("login keeps app locations and filters, discards credentials and rejects external targets", () => {
  for (const path of ["//host.com", "https://host.com", "/\\host", "/%2fhost", "/tracks/../admin",
    "/login?next=/", "/reset-password", "/api/signals", "/tracks/0", "/\n/host", null]) {
    assert.equal(returnPath(path), null);
  }
  assert.equal(returnPath("/tracks/12?token=private#comments"), "/tracks/12#comments");
  assert.equal(returnPath("/beta?token=private#rules"), "/beta#rules");
  assert.equal(returnPath("/?keyword=Air+Band&artistId=Lee&code=private"), "/?keyword=Air+Band&artistId=Lee");
  assert.equal(withReturn("/login?verified=1", "/playlists"), "/login?verified=1&next=%2Fplaylists");
  assert.equal(withReturn("/login", "/admin"), "/login?next=%2Fadmin");
});

test("search supports artist, title, width normalization, combined filters and old artist links", () => {
  const track = { title: "北方", artist_name: " Ｍoon 乐队 ", created_by: "a1-b2" };
  assert.ok(matchesTrack(track, normalizeSearch(" MOON "), ""));
  assert.ok(matchesTrack(track, "方", "乐队"));
  assert.ok(matchesTrack(track, "", "a1-b2"));
  assert.ok(!matchesTrack(track, "北", "other"));
});

test("automatic continuation obeys mode and manual next can skip repeat-one", () => {
  assert.equal(nextIndex(0,2,"sequence",true),1);
  assert.equal(nextIndex(1,2,"sequence",true),-1);
  assert.equal(nextIndex(1,2,"repeat-all",true),0);
  assert.equal(nextIndex(0,2,"repeat-one",true),0);
  assert.equal(nextIndex(0,2,"repeat-one"),1);
  assert.equal(nextIndex(1,2,"shuffle",true),0);
  assert.equal(nextIndex(0,0,"shuffle"),-1);
});

test("restore preserves order and skips unpublished, replaced or duplicate tracks", () => {
  for (const input of ["{", "null", "{}", '{"tracks":[[1,0]]}']) assert.equal(parseQueue(input), null);
  const saved = parseQueue(JSON.stringify({tracks:[[3,1],[2,1],[1,1],[4,1],[1,1]],id:2,time:9,mode:"shuffle",volume:0.4}));
  const rows = [1,2,3,4].map(id => ({id,audio_version:id === 2 ? 2 : 1,status:id === 4 ? "blocked" : "published"}));
  const state = restoredQueue(saved, rows);
  assert.deepEqual(state.tracks.map(t => t.id),[3,1]);
  assert.equal(state.time,0);
  assert.equal(state.current.id,3);
  assert.equal(restoredQueue({...saved,id:1},rows).time,9);
});
