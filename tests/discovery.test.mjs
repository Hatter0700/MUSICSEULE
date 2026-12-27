import test from "node:test";
import assert from "node:assert/strict";
import { adjustWeights, readWeights, rankTracks, tunings, modes, score } from "../utils/discovery.ts";
import { trackStats, summarize } from "../utils/track-stats.ts";

function item(id, changes = {}) {
  return {
    id, created_by: "a" + id, created_at: "2026-12-20T00:00:00Z",
    signals: {
      track_id: id, recommendation_score: 10 - id / 100,
      average_score: 7, rating_count: 0, unique_listener_count: 0, play_count: 0,
      comment_count: 0, playlist_add_count: 0, impression_count: 100,
      bayesian_quality_score: 7, engagement_score: 0, freshness_score: 1,
      discovery_boost_score: 0.5, exploration_score: 1, ...changes,
    },
  };
}

test("balanced uses the database, tuning weights sum to 100 and prioritize different signals", () => {
  for (const m of modes) assert.equal(tunings[m].weights.reduce((a,b) => a+b),100);
  const tracks = [
    item(1, {rating_count:4,average_score:9.4,bayesian_quality_score:9.2}),
    item(2, {freshness_score:10}),
    item(3, {discovery_boost_score:7,exploration_score:10,impression_count:0}),
  ];
  assert.equal(score(tracks[0].signals,"balanced"),9.99);
  for (const [mode,id] of [["quality",1],["fresh",2],["explore",3]]) {
    const first = rankTracks(tracks,mode,0)[0];
    assert.equal(first.id,id);
    assert.ok(first.reason.length);
  }
});

test("custom sliders preserve the selected percent and allocate exactly 100 even at the boundaries", () => {
  const base = tunings.fresh.weights;
  for (const weights of [base, [0,0,0,100,0], [1,1,1,1,96]]) {
    for (let index = 0; index < 5; index++) {
      for (let value = 0; value <= 100; value++) {
        const next = adjustWeights(weights,index,value);
        assert.equal(next[index],value);
        assert.deepEqual(readWeights(JSON.stringify(next)),next);
      }
    }
  }
  assert.deepEqual(adjustWeights([100,0,0,0,0],0,20),[20,20,20,20,20]);
  assert.deepEqual(adjustWeights(base,3,10),[40,20,20,10,10]);
  assert.deepEqual(base,[20,10,10,55,5]);
  for (const input of [null,"","{","null","{}","[100]","[20,20,20,20,21]","[110,-10,0,0,0]",
    "[0,1.5,98.5,0,0]", '[0,0,0,0,"100"]']) assert.equal(readWeights(input),null);
});

test("custom percentages change recommendations and explanations while search keeps its order", () => {
  const tracks = [item(1,{rating_count:4,average_score:9,bayesian_quality_score:9}),
    item(2,{freshness_score:10}),item(3,{engagement_score:9,unique_listener_count:18})];
  const weights = [0,100,0,0,0];
  const top = rankTracks(tracks,weights,0)[0];
  assert.equal(top.id,3);
  assert.equal(top.rankScore,9);
  assert.match(top.reason,/18 人完整听过/);
  assert.equal(rankTracks(tracks,weights,0,true)[0].id,1);
  assert.equal(rankTracks(tracks,[0,0,0,100,0],0)[0].id,2);
  assert.deepEqual(rankTracks(tracks,[45,20,15,10,10],0),rankTracks(tracks,"balanced",0));
});

test("fixed slots promote the lower quartile even with low base rank, no duplicates, ties rotate daily", () => {
  const tracks = Array.from({length:32}, (_,i) => item(i+1, {impression_count:i<24?100:1}));
  const day = rankTracks(tracks,"balanced",0);
  assert.deepEqual(day.filter(t => t.slot).map(t => t.id),[25,26,27,28]);
  assert.deepEqual(day.flatMap((t,i) => t.slot ? [i+1] : []), [4,9,14,19]);
  assert.deepEqual(rankTracks(tracks,"balanced",0),day);
  assert.equal(rankTracks(tracks,"balanced",1)[3].id,26);
  assert.equal(new Set(day.map(t=>t.id)).size,tracks.length);
  assert.match(day[3].reason,/登录曝光 1 次/);
  assert.equal(tracks[3].id,4);
});

test("rotation stays inside exposure groups and does not invent parity differences", () => {
  const tracks = Array.from({length:24}, (_,i) => item(i+1,{impression_count:i<18 ? 30 : i<20 ? 0 : 1}));
  const day = rankTracks(tracks,"balanced",3);
  assert.deepEqual(day.filter(t=>t.slot).map(t=>t.id),[20,19,24,21]);
  const equal = tracks.map((_,i)=>item(i+1));
  assert.ok(rankTracks(equal,"balanced",1).every(t=>!t.slot));
});

test("first 20 keep artist diversity when possible, including discovery; short catalogs remain complete", () => {
  const items = Array.from({length:40}, (_,i) => ({
    ...item(i+1,{impression_count:0}), created_by: i<14?"a":"b"+i,
  }));
  const list = rankTracks(items,"balanced",0);
  assert.equal(list.slice(0,20).filter(t=>t.created_by==="a").length,2);
  assert.equal(list.length,40);
  assert.equal(rankTracks(items.slice(0,7),"fresh",0).length,7);
  assert.equal(rankTracks(items.slice(0,3),"explore",0).some(t=>t.slot),false);
  assert.deepEqual(rankTracks([],"balanced",0),[]);
});

test("search never inserts discoveries; missing data is not zero exposure or a real rating", () => {
  const tracks = [item(1),item(2),item(3),item(4),item(5,{impression_count:0})];
  const results = rankTracks(tracks,"explore",2,true);
  assert.deepEqual(results.map(t => t.id),[1,2,3,4,5]);
  assert.ok(results.every(t => !t.slot && !t.reason));
  const normal = rankTracks([...tracks.slice(0,4),{...item(5),signals:undefined}],"balanced",0);
  assert.ok(normal.every(t => !t.slot));
  assert.equal(normal[4].reason,"");
  assert.doesNotMatch(normal[0].reason,/评出/);
});

test("effective plays, completions, real votes and weighted creator aggregates remain distinct", () => {
  const rows = [
    item(1, {average_score:8, rating_count:3, unique_listener_count:2, comment_count:2, playlist_add_count:1}),
    item(2, {average_score:6, rating_count:1, unique_listener_count:1, comment_count:1}),
    item(3),
  ];
  const map = trackStats(rows.map(x => x.signals), [{track_id:1,play_count:14},{track_id:2,play_count:3}]);
  assert.equal(map.get(3).average,null);
  assert.equal(map.get(3).plays,0);
  assert.equal(summarize([]).average,null);
  assert.deepEqual(summarize([...map.values()]),{
    plays:17, completions:3, ratings:4, average:7.5, commenters:3, collectors:1, impressions:300,
  });
});
