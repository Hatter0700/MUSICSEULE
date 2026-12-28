import { Readable, addAbortSignal } from "node:stream";
import type OSS from "ali-oss";

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start > end ? null : { start, end };
}

// Keep untrusted object metadata and OSS URLs out of the application origin.
const types: Record<string,string> = {
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", flac: "audio/flac",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
};

export async function streamAsset(request: Pick<Request, "headers" | "method" | "signal">, client: Pick<OSS, "head" | "getStream">, key: string) {
  const mime = types[key.split(".").at(-1)!.toLowerCase()];
  const audio = key.startsWith("audio/");
  const headers = new Headers({
    "Cache-Control": "private, no-store, no-transform", "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff", "X-Accel-Buffering": "no",
    "Content-Security-Policy": "default-src 'none'; sandbox",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  if (typeof mime !== "string" || !mime.startsWith(audio ? "audio/" : "image/")) {
    return new Response(null, { status: 404, headers });
  }
  const info = await client.head(key);
  const meta = new Headers(info.res.headers as HeadersInit);
  const size = Number(meta.get("content-length"));
  if (!Number.isSafeInteger(size) || size <= 0 || size > (audio ? 50 : 5) * 1024 ** 2) {
    return new Response(null, { status: 502, headers });
  }
  headers.set("Content-Type", mime);
  headers.set("Content-Length", String(size));
  const etag = meta.get("etag");
  if (etag) headers.set("ETag", etag);
  if (request.method === "HEAD") return new Response(null, { headers });

  const validator = request.headers.get("if-range");
  const requested = validator && validator !== etag ? null : request.headers.get("range");
  const range = requested !== null ? byteRange(requested, size) : null;
  if (requested !== null && !range) {
    headers.set("Content-Range", "bytes */" + size);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }
  const upstream: Record<string,string> = {};
  if (etag) upstream["If-Match"] = etag;
  if (range) {
    const interval = range.start + "-" + range.end;
    upstream.Range = "bytes=" + interval;
    upstream["x-oss-range-behavior"] = "standard";
    headers.set("Content-Range", "bytes " + interval + "/" + size);
    headers.set("Content-Length", String(range.end - range.start + 1));
  }
  request.signal.throwIfAborted();
  const { stream, res } = await client.getStream(key, { headers: upstream });
  const returned = new Headers(res.headers as HeadersInit);
  const status = range ? 206 : 200;
  if (res.status !== status || returned.get("content-length") !== headers.get("content-length")
    || returned.get("content-range") !== headers.get("content-range")) {
    stream?.destroy();
    throw new Error("Unexpected OSS response");
  }
  const body = Readable.toWeb(addAbortSignal(request.signal, stream as Readable), {
    strategy: { highWaterMark: 1 },
  }) as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers });
}
