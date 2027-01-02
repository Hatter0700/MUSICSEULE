import assert from "node:assert/strict";
import { test } from "node:test";
import { PassThrough, Readable } from "node:stream";
import { backupSource, streamAsset } from "../utils/media-stream.ts";
import { identifyAsset } from "../utils/asset-file.ts";
import { migrate } from "../scripts/migrate-media.mjs";

const path = "audio/owner/test.mp3";
const head = async () => ({ res: { headers: {
  "content-length":"10", etag:'"test"', "content-type":"text/html", "x-oss-custom":"secret",
} } });
const request = (headers={}, init={}) => new Request("https://localhost/", {headers, ...init});

test("backup reads require matching bytes, hide the signed URL and pin ranged reads to the ETag", async t => {
  const url = "https://storage.invalid/file?token=local-only";
  const client = backupSource(url,10,new AbortController().signal);
  t.mock.method(globalThis, "fetch", async (target, options) => {
    assert.equal(target,url);
    assert.equal(options.redirect,"error");
    assert.equal(options.cache,"no-store");
    if (options.method === "HEAD") return new Response(null, { headers: {
      "Content-Length":"10", ETag:'"version"', "Set-Cookie":"secret", Location:url,
    }});
    assert.deepEqual(options.headers, {"Accept-Encoding":"identity","If-Match":'"version"',Range:"bytes=2-5"});
    return new Response("2345",{status:206,headers:{"Content-Length":"4","Content-Range":"bytes 2-5/10"}});
  });
  const res = await streamAsset(request({Range:"bytes=2-5",Cookie:"secret",Authorization:"secret"}),client,path);
  assert.equal(res.status,206);
  assert.equal(await res.text(),"2345");
  assert.equal(res.headers.get("location"),null);
  assert.equal(res.headers.get("set-cookie"),null);
  await assert.rejects(streamAsset(request(),backupSource(url,9,new AbortController().signal),path),/metadata/);
});

test("bounded, open, suffix ranges and changed If-Range use the exact bytes requested", async () => {
  for (const [range, start, end, validator] of [
    ["bytes=1-2",1,2], ["bytes=8-",8,9], ["bytes=-4",6,9],
    ["bytes=4-25",4,9,'"test"'], ["bytes=4-5",0,9,'"changed"'],
  ]) {
    const partial = validator !== '"changed"';
    const slice = "0123456789".slice(start,end+1);
    const segment = start+"-"+end;
    const result = await streamAsset(request({range,...(validator && {"if-range":validator})}), {
      head, getStream: async (key, {headers}) => {
        assert.equal(key, path);
        assert.equal(headers["If-Match"], '"test"');
        assert.equal(headers.Range,partial ? "bytes="+segment : undefined);
        return {
          stream: Readable.from([Buffer.from(slice)]),
          res: {status:partial ? 206 : 200,headers: {
            "content-length":String(slice.length),
            ...(partial && {"content-range":"bytes "+segment+"/10"}),
          }},
        };
      },
    },path);
    assert.equal(result.status,partial ? 206 : 200);
    assert.equal(result.headers.get("content-type"),"audio/mpeg");
    assert.equal(result.headers.get("x-oss-custom"),null);
    assert.equal(await result.text(),slice);
  }
});

test("HEAD, invalid ranges and unsupported files never download a body", async () => {
  const res = await streamAsset(request({}, {method:"HEAD"}),{head},"covers/owner/test.png");
  assert.equal(res.headers.get("content-length"),"10");
  assert.equal(res.headers.get("content-type"),"image/png");
  assert.equal(res.body,null);
  for (const range of ["bytes=10-","bytes=2-1","bytes=-0","bytes=-","bytes=0-1,3-4"]) {
    const bad = await streamAsset(request({range}),{head},path);
    assert.equal(bad.status,416);
    assert.equal(bad.headers.get("content-range"),"bytes */10");
  }
  assert.equal((await streamAsset(request(),{},"covers/owner/test.mp3")).status,404);
  assert.equal(identifyAsset("audio","audio/mpeg",Buffer.from("<html>")),null);
  assert.equal(identifyAsset("covers","image/png",Buffer.from("ID3")),null);
});

test("disconnect and invalid upstream ranges close the OSS stream", async () => {
  const abort = new AbortController();
  const stream = new PassThrough();
  const res = {status:200,headers:{"content-length":"10"}};
  const response = await streamAsset(request({}, {signal:abort.signal}),
    {head, getStream:async()=>({stream,res})},path);
  abort.abort();
  await assert.rejects(response.arrayBuffer());
  assert.ok(stream.destroyed);
  const wrong = new PassThrough();
  await assert.rejects(streamAsset(request({range:"bytes=2-3"}),
    {head, getStream:async()=>({stream:wrong,res})},path), /Unexpected OSS/);
  assert.ok(wrong.destroyed);
});

test("migration plans without downloads, resumes without overwrite and rejects corrupted copies", async () => {
  let receipt, copy, puts = 0, downloads = 0;
  const row = { id:1, created_by:"owner", cover_url:null,
    audio_url:"https://example.invalid/storage/v1/object/public/track-assets/"+path };
  const db = {
    from: () => ({
      select(){return this;}, gt(_,id){this.id=id;return this;}, order(){return this;}, eq(){return this;},
      limit(){return {data:this.id ? [] : [row]};}, single(){return {data:{oss_only:false}};},
      maybeSingle(){return {data:receipt};}, insert(data){receipt=data;return {};},
    }),
    storage:{from:()=>({download(key){
      downloads++;
      assert.equal(key,path);
      return {data:new Blob(["ID3-test"])};
    }})},
  };
  const bucket = {
    head(){if (!copy) throw Object.assign(new Error(),{status:404});
      return {res:{headers:{"content-length":String(copy.length)}}};},
    put(key, data, options){
      assert.equal(options.headers["x-oss-forbid-overwrite"],"true");
      assert.equal(key,path);
      puts++;
      copy = Buffer.from(data);
    },
    get:()=>({content:copy}),
  };
  assert.deepEqual(await migrate(db,null,"--plan"),{objects:1});
  assert.equal(downloads,0);
  for (const mode of ["--copy","--copy","--verify"]) {
    assert.deepEqual(await migrate(db,bucket,mode),{objects:1,bytes:8});
  }
  assert.equal(puts,1);
  assert.equal(receipt.owner_id,"owner");
  copy[0] = 0;
  await assert.rejects(migrate(db,bucket,"--copy"),/Byte mismatch/);
  assert.equal(puts,1);
  row.audio_url = "audio/someone/test.mp3";
  await assert.rejects(migrate(db,null,"--plan"),/Invalid legacy path/);
});
