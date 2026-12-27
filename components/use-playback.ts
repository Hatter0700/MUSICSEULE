"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from "react";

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
  actor: string,
  generation: number
) {
  const id = track?.id;
  const version = track?.audio_version;
  const published = track?.status === "published";
  const notify = useEffectEvent((id: number, audioVersion: number, user: string, result: PlaybackResult | null) => {
    if (actor !== user) return;
    window.dispatchEvent(new CustomEvent("musicseule:listen", { detail: { id, audioVersion, result } }));
  });
  const pending = useRef<Promise<void>>(Promise.resolve());

  useLayoutEffect(() => {
    const audio = ref.current;
    if (!audio || !id || !version || !published) return;
    const trackId = id;
    const audioVersion = version;
    let active = true;
    let session: Promise<string | null> | undefined;
    let lastReport = 0;
    let sessionReady = 0;
    let counted = false;
    let complete = false;

    function start() {
      if (session) return;
      lastReport = performance.now();
      // Serialize starts behind the previous final report. Audio can advance immediately.
      session = pending.current.then(async () => {
        if (!active) return null;
        const started = await signal({ type: "start", id, version });
        sessionReady = performance.now();
        return started.session;
      }).catch(() => {
        if (active) notify(trackId, audioVersion, actor, null);
        return null;
      });
      pending.current = session.then(() => undefined);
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
      const fullShortPlay = event.type === "ended" && audio.duration <= 15 && covered >= audio.duration * 900;
      lastReport = now;
      const token = session;
      pending.current = pending.current.then(async () => {
        if (complete) return;
        const key = await token;
        if (!key) return;
        const payload = { type: "progress", session: key, ranges };
        let result: PlaybackResult = await signal(payload);
        // A slow start request can leave the server clock behind a short track.
        // Re-submit the same played intervals once, never increase coverage locally.
        if (fullShortPlay && !result.complete) {
          const delay = Math.min(2000, sessionReady + covered - performance.now());
          if (delay > 0) await new Promise(resolve => window.setTimeout(resolve, delay));
          result = await signal(payload);
        }
        if (result.complete || result.effective !== counted) notify(trackId, audioVersion, actor, result);
        counted = result.effective;
        complete = result.complete;
      }).catch(() => {
        if (active) notify(trackId, audioVersion, actor, null);
      });
    }

    audio.addEventListener("playing", start);
    audio.addEventListener("timeupdate", report);
    audio.addEventListener("pause", report);
    audio.addEventListener("ended", report);
    return () => {
      if (!audio.ended && !audio.paused) report(new Event("pause"));
      active = false;
      audio.removeEventListener("playing", start);
      audio.removeEventListener("timeupdate", report);
      audio.removeEventListener("pause", report);
      audio.removeEventListener("ended", report);
    };
  }, [ref, id, version, published, actor, generation]);
}

export function usePlaybackResult(track: Source | null, onResult: (id: number, result: PlaybackResult | null) => void) {
  const receive = useEffectEvent((event: Event) => {
    const { id, audioVersion, result } = (event as CustomEvent).detail;
    if (track && track.id === id && track.audio_version === audioVersion) onResult(id, result);
  });
  useEffect(() => {
    const listener = (event: Event) => receive(event);
    window.addEventListener("musicseule:listen", listener);
    return () => window.removeEventListener("musicseule:listen", listener);
  }, []);
}
