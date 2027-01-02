// Loaded exclusively in the isolated route test child process.
/* eslint-disable @typescript-eslint/no-require-imports */
const { Readable } = require("node:stream");
const assert = require("node:assert/strict");
const { ECSRAMRoleCredentialsProvider } = require("@alicloud/credentials");
const OSS = require("ali-oss");
const { silence } = require("./silence.mjs");
ECSRAMRoleCredentialsProvider.prototype.getCredentials = async () => ({
  accessKeyId:"fixture", accessKeySecret:"fixture", securityToken:"fixture",
});
OSS.prototype.head = async function (path) {
  const external = process.env.OSS_AUTH_MODE === "ram";
  assert.equal(this.options.endpoint.hostname, external ? "oss-cn-hongkong.aliyuncs.com" : "oss-cn-hongkong-internal.aliyuncs.com");
  assert.equal(this.options.endpoint.protocol, "https:");
  assert.equal(this.options.accessKeyId, external ? "external-fixture" : "fixture");
  return { res: { headers: {"content-length":path.endsWith(".wav") ? "16044" : "10",etag:'"123"'} } };
};
OSS.prototype.getStream = async function (path, { headers }) {
  if (path.endsWith(".wav")) return {
    stream: Readable.from([silence(1)]), res: {status:200, headers:{"content-length":"16044"}},
  };
  const partial = !!headers.Range;
  if (partial) assert.equal(headers.Range, "bytes=2-5");
  return {
    stream: Readable.from([Buffer.from(partial ? "2345" : "0123456789")]),
    res: { status: partial ? 206 : 200, headers: partial
      ? {"content-length":"4","content-range":"bytes 2-5/10"} : {"content-length":"10"} },
  };
};
OSS.prototype.put = async function (path, bytes, options) {
  assert.equal(options.headers["x-oss-forbid-overwrite"],"true");
  assert.equal(bytes.length, 11 * 1024 ** 2);
};
OSS.prototype.delete = async function (path) { assert.match(path, /\/oss-.*\.mp3$/); };
