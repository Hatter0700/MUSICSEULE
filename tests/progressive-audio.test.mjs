import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { progressiveAudio } from "../utils/progressive-audio.ts";

const track = {status:"published",audio_mime_type:"audio/mpeg",audio_file_size:530000,duration_ms:30000};
const url = "/api/media/1/audio?v=3";
const segment = (start,end) => new Response(new Uint8Array(end-start+1), {
  status:206, headers:{"Content-Type":"audio/mpeg","Content-Range":"bytes "+start+"-"+end+"/530000"},
});
function fixture(t) {
  const objects=[];
  class Source extends EventTarget {
    static isTypeSupported(type) { return type==="audio/mpeg"; }
    constructor(){ super(); objects.push(this); }
    addSourceBuffer(){
      const buf = new EventTarget();
      buf.buffered = {length:0};
      buf.appendBuffer = () => queueMicrotask(()=>buf.dispatchEvent(new Event("updateend")));
      return buf;
    }
    endOfStream(){ this.done=true; }
  }
  const original=globalThis.MediaSource;
  globalThis.MediaSource=Source;
  t.after(()=>{if(original)globalThis.MediaSource=original;else delete globalThis.MediaSource});
  t.mock.method(URL,"createObjectURL",()=>"blob:test");
  const revoke=t.mock.method(URL,"revokeObjectURL",()=>{});
  const el=Object.assign(new EventTarget(),{paused:false,currentTime:0,buffered:{length:0}});
  const fallback=t.mock.fn();
  const start=()=>{
    const stop=progressiveAudio(el,track,url,fallback);
    const source=objects.at(-1);
    source.dispatchEvent(new Event("sourceopen"));
    return {source,stop};
  };
  return {start,el,fallback,revoke};
}

test("small files, drafts, unsupported browsers and missing durations stay native",()=>{
  for(const variant of [track,{...track,audio_file_size:10},{...track,duration_ms:null},
    {...track,status:"draft"},{...track,audio_mime_type:"audio/flac"}]){
    assert.equal(progressiveAudio({},variant,url,()=>{}),undefined);
  }
});

test("MP3 requests contiguous ranges and does not fetch the next block while paused",async t=>{
  const {start,el,fallback,revoke}=fixture(t);
  const ranges=[];
  t.mock.method(globalThis,"fetch",async (src,opts)=>{
    assert.equal(src,url);
    ranges.push(opts.headers.Range);
    if(ranges.length===1){el.paused=true;return segment(0,524287)}
    return segment(524288,529999);
  });
  const {source,stop}=start();
  await tick();
  assert.deepEqual(ranges,["bytes=0-524287"]);
  el.paused=false;
  el.dispatchEvent(new Event("play"));
  await tick();
  assert.deepEqual(ranges,["bytes=0-524287","bytes=524288-529999"]);
  assert.equal(source.done,true);
  assert.equal(fallback.mock.callCount(),0);
  stop();
  assert.equal(revoke.mock.callCount(),1);
});

test("bad partial response falls back and cannot restart the previous song", async t=>{
  const {start,el,fallback}=fixture(t);
  t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:404}));
  const {stop}=start();
  await tick();
  assert.deepEqual(fallback.mock.calls[0].arguments,[0,true]);
  stop();
  el.dispatchEvent(new Event("error"));
  assert.equal(fallback.mock.callCount(),1);
});

test("unbuffered seek returns to native seeking, aborts requests and preserves pause", async t=>{
  const {start,el,fallback}=fixture(t);
  let signal;
  t.mock.method(globalThis,"fetch",async(_,opts)=>{signal=opts.signal;return segment(0,524287)});
  const {stop}=start();
  el.currentTime=24;el.paused=true;
  el.dispatchEvent(new Event("seeking"));
  await tick();
  assert.ok(signal.aborted);
  assert.deepEqual(fallback.mock.calls[0].arguments,[24,false]);
  stop();
});
