"use client";

import {
  createContext, useContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState,
  useSyncExternalStore, type ReactNode, type RefObject,
} from "react";
import { useViewer } from "@/components/viewer-provider";
import { usePlayback } from "@/components/use-playback";
import { PlayerBar } from "@/components/player-bar";
import { audioSrc, coverSrc } from "@/utils/media";
import { progressiveAudio } from "@/utils/progressive-audio";
import { createClient } from "@/utils/supabase/client";
import { nextIndex, parseQueue, restoredQueue, sameTrack, type PlayMode, type QueueTrack } from "@/utils/queue";

type Queue = { tracks: QueueTrack[]; current: QueueTrack | null; generation: number };
const empty: Queue = { tracks: [], current: null, generation: 0 };

function useController() {
  const audio = useRef<HTMLAudioElement>(null);
  const viewer = useViewer();
  const [actor, setActor] = useState<string>();
  const [queue, setQueue] = useState(empty);
  const [mode, setMode] = useState<PlayMode>("sequence");
  const [volume, setVolume] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const { tracks, current, generation } = queue;
  const index = tracks.findIndex(t => sameTrack(t, current));
  const source = current && audioSrc(current);
  const autoStart = useRef(false);
  const resumeAt = useRef(0);
  const interacted = useRef(false);

  // Never restore a signed-in listener's queue into another account.
  const identity = viewer === undefined ? undefined : viewer?.id ?? "guest";
  if (identity && identity !== actor) {
    setActor(identity);
    if (actor && actor !== "guest") {
      setQueue(empty);
      setMode("sequence");
      setVolume(1);
    }
  }
  const storageKey = actor && "musicseule:queue:v1:" + actor;
  useEffect(() => {
    if (!storageKey) return;
    let canceled = false;
    interacted.current = false;
    async function restore() {
      if (!storageKey || audio.current?.hasAttribute("src")) return;
      const saved = parseQueue(localStorage.getItem(storageKey));
      if (!saved) return;
      const rows: QueueTrack[] = [];
      for (let offset = 0; offset < saved.tracks.length; offset += 100) {
        const { data, error } = await createClient().from("tracks")
          .select("id,title,artist_name,cover_url,audio_version,status,audio_mime_type,audio_file_size,duration_ms")
          .in("id", saved.tracks.slice(offset, offset + 100).map(([id]) => id)).eq("status", "published");
        if (error || canceled || interacted.current) return;
        rows.push(...data);
      }
      const restored = restoredQueue(saved, rows);
      if (!restored.current) {
        localStorage.removeItem(storageKey);
        return;
      }
      resumeAt.current = restored.time;
      setMode(saved.mode);
      setVolume(saved.volume);
      setQueue({ ...restored, generation: 0 });
    }
    void restore().catch(() => {}); // Storage may be disabled in private browsing.
    return () => { canceled = true; };
  }, [storageKey]);

  useEffect(() => {
    const el = audio.current;
    if (!storageKey || !el || !current) return;
    const key = storageKey;
    const snapshot = {
      tracks: tracks.filter(t => t.status === "published").map(t => [t.id, t.audio_version]),
      id: current.id, volume, mode,
    };
    function save() {
      if (!el || !current) return;
      try {
        if (!snapshot.tracks.length) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify({
          ...snapshot, time: current.status !== "published" || el.ended ? 0 : resumeAt.current || el.currentTime,
        }));
      } catch { /* Playback still works when device storage is unavailable. */ }
    }
    save();
    const timer = window.setInterval(() => { if (!el.paused) save(); }, 5000);
    window.addEventListener("pagehide", save);
    el.addEventListener("pause", save);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pagehide", save);
      el.removeEventListener("pause", save);
    };
  }, [current, tracks, mode, storageKey, volume]);

  function start(el: HTMLAudioElement) {
    if (el.error) el.load();
    void el.play().catch(reason => {
      if (reason.name === "AbortError") return;
      setPlaying(false);
      setWaiting(false);
      setError(reason.name === "NotAllowedError" ? "请点播放继续" : "无法播放，点播放重试或切歌");
    });
  }

  usePlayback(audio, current, actor ?? "guest", generation);
  useLayoutEffect(() => {
    const el = audio.current;
    if (!el) return;
    if (el.getAttribute("src") === source && !source) return;
    const position = resumeAt.current || (el.getAttribute("src") === source && !autoStart.current ? el.currentTime : 0);
    const play = autoStart.current || (el.getAttribute("src") === source && !el.paused);
    autoStart.current = false;
    resumeAt.current = position;
    el.pause();
    if (process.env.NEXT_PUBLIC_TRACK_STORAGE === "oss" && current && source && play && !position) {
      const cleanup = progressiveAudio(el, current, source, (time, resume) => {
        resumeAt.current = time;
        el.src = source;
        if (resume) start(el);
      });
      if (cleanup) {
        start(el);
        return cleanup;
      }
    }
    if (source) el.src = source;
    else el.removeAttribute("src");
    el.load();
    if (source && play) start(el);
  }, [source, current, generation, actor]);

  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);

  function seek(time: number) {
    const el = audio.current;
    if (el && Number.isFinite(el.duration) && Number.isFinite(time)) {
      el.currentTime = Math.max(0, Math.min(el.duration, time));
    }
  }
  function toggle() {
    const el = audio.current;
    if (!el || !current) return;
    if (el.paused) {
      setError("");
      if (el.ended) choose(current, tracks);
      else start(el);
    } else el.pause();
  }
  function choose(track: QueueTrack, list: QueueTrack[], play = true) {
    if (track.status === "blocked") return;
    interacted.current = true;
    resumeAt.current = 0;
    autoStart.current = play;
    setWaiting(play);
    setError("");
    setPlaying(false);
    setQueue({ current: track, tracks: list, generation: generation + 1 });
  }
  function playTrack(track: QueueTrack, list: QueueTrack[] = [track]) {
    if (sameTrack(track, current)) return toggle();
    const items = list.filter(t => t.status === "published" || sameTrack(t, track));
    choose(track, items.some(t => sameTrack(t, track)) ? items : [track, ...items]);
  }
  function append(track: QueueTrack) {
    if (track.status !== "published" || tracks.some(t => sameTrack(t, track))) return;
    if (!current) choose(track, [track], false);
    else setQueue({ ...queue, tracks: [...tracks.filter(t => t.id !== track.id), track] });
  }
  function skip(direction: 1 | -1, automatic = false) {
    const target = direction === 1 ? nextIndex(index, tracks.length, mode, automatic)
      : (index + tracks.length - 1) % tracks.length;
    if (tracks[target]) choose(tracks[target], tracks);
    else setPlaying(false);
  }
  function clear() {
    interacted.current = true;
    autoStart.current = false;
    resumeAt.current = 0;
    setQueue(empty);
    setPlaying(false);
    try { if (storageKey) localStorage.removeItem(storageKey); } catch {}
  }
  function remove(at: number) {
    const remaining = tracks.filter((_, i) => i !== at);
    if (!remaining.length) clear();
    else if (at === index) choose(remaining[at] ?? remaining[0], remaining, playing);
    else setQueue({ ...queue, tracks: remaining });
  }
  function move(at: number, by: number) {
    const items = [...tracks];
    if (!items[at + by]) return;
    items.splice(at + by, 0, ...items.splice(at, 1));
    setQueue({ ...queue, tracks: items });
  }

  const mediaToggle = useEffectEvent(toggle);
  const mediaSkip = useEffectEvent(skip);
  const mediaSeek = useEffectEvent(seek);
  useEffect(() => {
    if (!("mediaSession" in navigator) || !current) return;
    const session = navigator.mediaSession;
    const cover = coverSrc(current);
    if (typeof MediaMetadata !== "undefined") {
      session.metadata = new MediaMetadata({
        title: current.title, artist: current.artist_name, artwork: cover ? [{ src: cover }] : [],
      });
    }
    const actions: [MediaSessionAction, MediaSessionActionHandler][] = [
      ["play", () => { if (audio.current?.paused) mediaToggle(); }],
      ["pause", () => audio.current?.pause()],
      ["nexttrack", () => mediaSkip(1)], ["previoustrack", () => mediaSkip(-1)],
      ["seekto", e => mediaSeek(e.seekTime ?? 0)],
    ];
    for (const [name, handler] of actions) {
      try { session.setActionHandler(name, handler); } catch { /* Unsupported action. */ }
    }
    return () => {
      session.metadata = null;
      session.playbackState = "none";
      for (const [name] of actions) {
        try { session.setActionHandler(name, null); } catch {}
      }
    };
  }, [current]);

  useEffect(() => {
    if ("mediaSession" in navigator && current) {
      navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    }
  }, [current, playing]);

  const events = {
    onLoadedMetadata() {
      if (resumeAt.current && resumeAt.current < (audio.current?.duration ?? 0)) seek(resumeAt.current);
      resumeAt.current = 0;
    },
    onWaiting() { setWaiting(true); },
    onCanPlay() { setWaiting(false); },
    onPlaying() { setPlaying(true); setWaiting(false); setError(""); },
    onPause() { setPlaying(false); setWaiting(false); },
    onEnded() { skip(1, true); },
    onError() {
      if (!source) return;
      setPlaying(false);
      setWaiting(false);
      setError("无法播放，点播放重试或切歌");
    },
  };
  const player = { audio, track: current, tracks, index, playing, error, waiting, mode, setMode,
    volume, setVolume, seek, toggle, playTrack, append, skip, clear, remove, move };
  return { player, events, audio };
}

type PlayerValue = ReturnType<typeof useController>["player"];
const Player = createContext<PlayerValue | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { audio, events, player } = useController();
  return (
    <Player.Provider value={player}>
      <audio className="track-player-audio" ref={audio} preload="metadata" {...events} />
      {children}
      {player.track && <PlayerBar />}
    </Player.Provider>
  );
}

export function usePlayer() {
  const player = useContext(Player);
  if (!player) throw new Error("PlayerProvider is missing");
  return player;
}

// Only the bar and the detail view need to render on every time update.
export function usePosition(ref: RefObject<HTMLAudioElement | null>) {
  const subscribe = (notify: () => void) => {
    const el = ref.current;
    const events = ["timeupdate", "durationchange", "emptied", "seeking"];
    events.forEach(event => el?.addEventListener(event, notify));
    return () => events.forEach(event => el?.removeEventListener(event, notify));
  };
  const time = useSyncExternalStore(subscribe, () => ref.current?.currentTime || 0, () => 0);
  const duration = useSyncExternalStore(subscribe, () => ref.current?.duration || 0, () => 0);
  return { time, duration: Number.isFinite(duration) ? duration : 0 };
}

export function usePlaylistPlayer(items: { tracks: QueueTrack }[]) {
  const player = usePlayer();
  const list = items.map(item => item.tracks);
  const active = list.findIndex(t => sameTrack(t, player.track));
  const currentIndex = Math.max(0, active);
  const playAt = (i: number) => {
    if (list[i]) player.playTrack(list[i], list);
  };
  return {
    currentIndex, playAt, isPlaying: active >= 0 && player.playing,
    playMode: player.mode, setPlayMode: player.setMode,
    togglePlayback: () => playAt(currentIndex),
    playNext: () => playAt(nextIndex(currentIndex, list.length, player.mode)),
    playPrevious: () => playAt((currentIndex + list.length - 1) % list.length),
  };
}
