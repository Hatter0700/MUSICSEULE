import { randomUUID } from "node:crypto";
import { hongKongBucket, privatePutHeaders } from "../utils/oss.ts";
import { streamAsset } from "../utils/media-stream.ts";

// Only delete the objects created by this probe. Never list production keys.
try {
  const bucket = await hongKongBucket();
  for (const [folder, suffix] of [["audio", "mp3"], ["covers", "jpg"]]) {
    const key = folder + "/probe-" + randomUUID() + "." + suffix;
    const bytes = Buffer.from("MUSICSEULE");
    await bucket.put(key, bytes, { headers: { ...privatePutHeaders } });
    try {
      const res = await streamAsset(new Request("https://localhost/", { headers: { Range: "bytes=2-4" } }), bucket, key);
      if (res.status !== 206 || await res.text() !== "SIC") throw new Error();
    } finally {
      await bucket.delete(key);
    }
    console.log("PASS", folder, "private object upload, ranged read, delete");
  }
} catch (error) {
  console.error("OSS probe failed. Check credentials, region, bucket and probe cleanup.", error?.status ?? "");
  process.exitCode = 1;
}
