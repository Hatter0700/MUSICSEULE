import test from "node:test";
import assert from "node:assert/strict";
import { mp3Index, seekIndex } from "../utils/mp3-index.ts";

// Synthetic frame headers and empty payloads. No recordings are needed.
function fixture(){
  const tag=Buffer.alloc(12);
  tag.write("ID3");tag[9]=2;
  const frames=Array.from({length:100},(_,i)=>{
    const frame=Buffer.alloc(i%2 ? 418 : 1044);
    frame.set([255,251,i%2 ? 0x92 : 0xe0,0]);
    return frame;
  });
  return Buffer.concat([tag,...frames]);
}
test("seek points follow actual MPEG frame lengths, skip tags and reject truncation",()=>{
  const file=fixture();
  const index=mp3Index(file);
  assert.equal(index.bytes,file.length);
  assert.equal(index.duration,115200/44100);
  assert.deepEqual(index.points[1],[39*1152/44100,12+20*1044+19*418]);
  assert.equal(mp3Index(file.subarray(0,-1)),null);
  file[12]=0;
  assert.equal(mp3Index(file),null);
});
test("seeking shares concurrent index requests, checks size and ignores non-MP3 assets",async()=>{
  const content=fixture();
  let reads=0;
  const bucket={
    head:async()=>({res:{headers:{"content-length":content.length,etag:"abc"}}}),
    get:async(key,opts)=>{assert.equal(opts.headers["If-Match"],"abc");reads++;return {content}},
  };
  const list=await Promise.all([1,2].map(()=>seekIndex(bucket,"audio/example.mp3")));
  assert.ok(list[0]?.points.length);
  assert.equal(list[0],list[1]);
  assert.equal(await seekIndex(bucket,"audio/example.mp3"),list[0]);
  assert.equal(await seekIndex(bucket,"audio/example.wav"),null);
  assert.equal(await seekIndex({...bucket,head:async()=>({res:{headers:{"content-length":20000000,etag:"abc"}}})},"audio/huge.mp3"),null);
  assert.equal(reads,1);
});
