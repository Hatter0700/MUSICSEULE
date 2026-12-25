"use client";

import { useEffect, useEffectEvent, useRef, type RefObject } from "react";

export type PlaybackResult = { effective: boolean; complete: boolean; eligible: boolean };
type Source = { id: number; audio_version: number; status: string };

async function signal(payload: object) {
  const response = await fetch("/api/signals", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload), keepalive: true,
  });
  if (!response.ok) throw new Error("Playback reporting failed");
  return response.json();
}

// One session per media source. The browser's played ranges exclude seeks,
// pauses and buffering. PostgreSQL independently merges and caps them.
export function usePlayback(
  ref: RefObject<HTMLAudioElement | null>,
  track: Source | null,
  onResult: (id: number, result: PlaybackResult | null) => void
) {
  const id = track?.id;
  const version = track?.audio_version;
  const published = track?.status === "published";
  const notify = useEffectEvent(onResult);
  const pending = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    const audio = ref.current;
    if (!audio || !id || !version || !published) return;
    const trackId = id;
    let active = true;
    let session: Promise<string | null> | undefined;
    let lastReport = 0;
    let counted = false;
    let complete = false;

    function start() {
      if (session) return;
      lastReport = performance.now();
      session = signal({ type: "start", id, version }).then(data => data.session).catch(() => {
        if (active) notify(trackId, null);
        return null;
      });
    }

    function report(event: Event) {
      if (complete || !session || !audio) return;
      const now = performance.now();
      const played = audio.played;
      const ranges: number[][] = [];
      let covered = 0;
      for (let i = 0; i < played.length && i < 128; i++) {
        const from = Math.round(played.start(i) * 1000);
        const to = Math.round(played.end(i) * 1000);
        if (to > from) {
          ranges.push([from, to]);
          covered += to - from;
        }
      }
      if (!ranges.length) return;
      const milestone = (!counted && covered >= 30000) || covered >= audio.duration * 900;
      if (event.type === "timeupdate" && now - lastReport < (milestone ? 1500 : 10000)) return;
      if (event.type === "pause" && audio.ended) return;
      lastReport = now;
      const token = session;
      pending.current = pending.current.then(async () => {
        if (complete) return;
        const key = await token;
        if (!key) return;
        const result: PlaybackResult = await signal({ type: "progress", session: key, ranges });
        if (active && (result.complete || result.effective !== counted)) notify(trackId, result);
        counted = result.effective;
        complete = result.complete;
      }).catch(() => {
        if (active) notify(trackId, null);
      });
    }

    audio.addEventListener("playing", start);
    audio.addEventListener("timeupdate", report);
    audio.addEventListener("pause", report);
    audio.addEventListener("ended", report);
    if (!audio.paused) start();
    return () => {
      active = false;
      audio.removeEventListener("playing", start);
      audio.removeEventListener("timeupdate", report);
      audio.removeEventListener("pause", report);
      audio.removeEventListener("ended", report);
    };
  }, [ref, id, version, published]);

  // React may dispatch onEnded before our native listener has queued the last report.
  return async () => {
    await Promise.resolve();
    await pending.current;
  };
}
