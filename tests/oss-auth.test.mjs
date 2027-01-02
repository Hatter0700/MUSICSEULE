import assert from "node:assert/strict";
import { test } from "node:test";
import { hongKongBucket } from "../utils/oss.ts";

test("external OSS rejects invalid settings before contacting metadata, then recovers", async () => {
  // The Node test runner gives this file its own process.
  process.env.OSS_BUCKET = "musicseule-test";
  process.env.OSS_AUTH_MODE = "other";
  await assert.rejects(hongKongBucket(), /Invalid OSS_AUTH_MODE/);
  process.env.OSS_AUTH_MODE = "ram";
  process.env.OSS_ACCESS_KEY_ID = "fixture";
  process.env.OSS_ACCESS_KEY_SECRET = "  ";
  await assert.rejects(hongKongBucket(), /Missing OSS RAM credentials/);
  process.env.OSS_ACCESS_KEY_SECRET = "fixture-secret";
  const bucket = await hongKongBucket();
  assert.equal(bucket.options.endpoint.hostname, "oss-cn-hongkong.aliyuncs.com");
  assert.equal(bucket.options.endpoint.protocol, "https:");
  assert.equal(bucket.options.authorizationV4, true);
  assert.equal(bucket, await hongKongBucket());
});
