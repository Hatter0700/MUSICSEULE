import type { QueueTrack } from "./queue";

const block = 512 * 1024;
const mime = "audio/mpeg";

// Keep one HTMLAudioElement and its played ranges. Only jump to verified
// frame boundaries. Missing indexes and unsupported browsers use native seek.
export function progressiveAudio(el: HTMLAudioElement, track: QueueTrack, url: string,
  fallback: (time: number, play: boolean) => void) {
  const size = Number(track.audio_file_size);
  const duration = Number(track.duration_ms) / 1000;
  if (track.status !== "published" || track.audio_mime_type !== mime || !Number.isSafeInteger(size) ||
      size <= block || size > 16 * 1024 ** 2 || !Number.isFinite(duration) || duration <= 0 ||
      typeof AbortSignal.any !== "function" || typeof MediaSource === "undefined" || !MediaSource.isTypeSupported(mime)) return;

  const source = new MediaSource();
  const blob = URL.createObjectURL(source);
  const controller = new AbortController();
  const { signal } = controller;
  let transfer = new AbortController();
  let buffer: SourceBuffer;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let index: Promise<{ bytes: number; duration: number; points: [number, number][] }> | undefined;
  function dispose() {
    clearTimeout(timer);
    transfer.abort();
    controller.abort();
    URL.revokeObjectURL(blob);
  }
  function native() {
    if (signal.aborted || el.src !== blob) return;
    const play = !el.paused || Boolean(el.error);
    dispose();
    fallback(el.currentTime, play);
  }
  el.addEventListener("seeking", () => {
    clearTimeout(timer);
    const ranges = el.buffered;
    for (let i = 0; i < ranges.length; i++) {
      if (el.currentTime >= ranges.start(i) && el.currentTime <= ranges.end(i)) return;
    }
    if (el.paused || source.readyState !== "open") return native();
    timer = setTimeout(() => {
      const time = el.currentTime;
      index ??= fetch(url + "&index=1", {
        signal: AbortSignal.any([signal, AbortSignal.timeout(4500)]), redirect: "error",
      }).then(r => r.json());
      void index.then(info => {
        if (signal.aborted || Math.abs(el.currentTime - time) > 0.05 || !el.seeking) return;
        if (info.bytes !== size || Math.abs(info.duration - duration) > 0.15) return native();
        // Include at least one second of decoder pre-roll for the bit reservoir.
        const point = info.points[Math.max(0, Math.floor(time) - 2)];
        if (!point || !Number.isSafeInteger(point[1]) || point[1] < 0 || point[1] >= size) return native();
        transfer.abort();
        transfer = new AbortController();
        buffer.abort();
        buffer.timestampOffset = point[0];
        run(point[1]);
      }).catch(native);
    }, 110);
  }, { signal });
  el.addEventListener("error", native, { signal });

  async function pump(position: number, request: AbortSignal) {
    let first = true;
    while (position < size) {
      request.throwIfAborted();
      if (!first && el.paused) {
        await new Promise<void>(resolve => el.addEventListener("play", () => resolve(), { signal: request, once: true }));
      }
      const end = Math.min(size, position + (first ? block : 2 * block)) - 1;
      first = false;
      const range = position + "-" + end;
      const response = await fetch(url, {
        headers: { Range: "bytes=" + range }, redirect: "error",
        signal: AbortSignal.any([request, AbortSignal.timeout(20000)]),
      });
      if (response.status !== 206 || response.headers.get("content-range") !== "bytes " + range + "/" + size ||
          response.headers.get("content-type") !== mime || !response.body) throw Error("Invalid audio segment");
      const reader = response.body.getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        request.throwIfAborted();
        await new Promise<void>(resolve => {
          buffer.addEventListener("updateend", () => resolve(), { once: true, signal: request });
          buffer.appendBuffer(value);
        });
        position += value.byteLength;
      }
      if (position !== end + 1) throw Error("Truncated audio segment");
    }
    if (!request.aborted) source.endOfStream();
  }
  function run(position: number) {
    const request = transfer.signal;
    void pump(position, request).catch(() => { if (!request.aborted) native(); });
  }
  source.addEventListener("sourceopen", () => {
    try {
      buffer = source.addSourceBuffer(mime);
      buffer.addEventListener("error", native, { signal });
      source.duration = duration;
      run(0);
    } catch { native(); }
  }, { once: true, signal });
  el.src = blob;
  return dispose;
}
