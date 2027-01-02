import { Readable, addAbortSignal } from "node:stream";
import type { ReadableStream as NodeWebStream } from "node:stream/web";

type MediaSource = {
  head(key: string): Promise<{ res: { headers: object } }>;
  getStream(key: string, options: { headers: Record<string, string> }): Promise<{
    stream?: Readable;
    res: { status: number; headers: object };
  }>;
};

// A server-only, explicit recovery mode for verified pre-migration objects.
// Never redirect the browser or forward any browser credentials to Storage.
export function backupSource(url: string, bytes: number, signal: AbortSignal): MediaSource {
  const options = { redirect: "error", cache: "no-store", signal } as const;
  return {
    async head() {
      const response = await fetch(url, { ...options, method: "HEAD", headers: { "Accept-Encoding": "identity" } });
      if (response.status !== 200 || !response.headers.get("etag") || Number(response.headers.get("content-length")) !== bytes) {
        throw new Error("Unverified backup metadata");
      }
      return { res: { headers: response.headers } };
    },
    async getStream(_key, { headers }) {
      const response = await fetch(url, {
        ...options, headers: {
          "Accept-Encoding": "identity", "If-Match": headers["If-Match"],
          ...(headers.Range ? { Range: headers.Range } : {}),
        },
      });
      if (!response.body) throw new Error("No backup data");
      return {
        stream: Readable.fromWeb(response.body as NodeWebStream<Uint8Array>),
        res: { status: response.status, headers: response.headers },
      };
    },
  };
}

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

export async function streamAsset(request: Pick<Request, "headers" | "method" | "signal">, client: MediaSource, key: string) {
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
  if (!stream || res.status !== status || returned.get("content-length") !== headers.get("content-length")
    || returned.get("content-range") !== headers.get("content-range")) {
    stream?.destroy();
    throw new Error("Unexpected OSS response");
  }
  const body = Readable.toWeb(addAbortSignal(request.signal, stream), {
    strategy: { highWaterMark: 1 },
  }) as ReadableStream<Uint8Array>;
  return new Response(body, { status, headers });
}
