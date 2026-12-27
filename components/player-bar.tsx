"use client";

import Link from "next/link";
import { useRef } from "react";
import {
  ChevronDown, ChevronUp, ListMusic, ListOrdered, Music2, Pause, Play, Repeat, Repeat1,
  Shuffle, SkipBack, SkipForward, Trash2, Volume2, VolumeX, X,
} from "lucide-react";
import { usePlayer, usePosition } from "@/components/player-provider";
import { TrackArtwork } from "@/components/track-artwork";
import { modeLabels, modes } from "@/utils/queue";
import { coverSrc } from "@/utils/media";
import styles from "./player-bar.module.css";

const icons = { sequence: ListOrdered, "repeat-all": Repeat, "repeat-one": Repeat1, shuffle: Shuffle };

export function formatTime(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

function Timeline() {
  const { audio, seek } = usePlayer();
  const { time, duration } = usePosition(audio);
  return (
    <div className={styles.timeline}>
      <span>{formatTime(time)}</span>
      <input type="range" aria-label="全局播放进度" min={0} max={duration} step={0.1}
        aria-valuetext={formatTime(time) + " / " + formatTime(duration)}
        value={Math.min(time, duration)} disabled={!duration} onChange={e => seek(e.target.valueAsNumber)} />
      <span>{formatTime(duration)}</span>
    </div>
  );
}

function Volume() {
  const { volume, setVolume } = usePlayer();
  const previous = useRef(1);
  return (
    <div className={styles.volume}>
      <button className={styles.control} aria-label={volume ? "静音" : "取消静音"} onClick={() => {
        if (volume) previous.current = volume;
        setVolume(volume ? 0 : previous.current);
      }}>
        {volume ? <Volume2 /> : <VolumeX />}
      </button>
      <input aria-label="音量" type="range" min={0} max={1} step={0.01}
        value={volume} onChange={e => setVolume(e.target.valueAsNumber)} />
    </div>
  );
}

function Mode({ label = false }: { label?: boolean }) {
  const { mode, setMode } = usePlayer();
  const Icon = icons[mode];
  return (
    <button className={styles.control} title={modeLabels[mode]} aria-label={"播放模式，" + modeLabels[mode]} data-active={mode !== "sequence"}
      onClick={() => setMode(modes[(modes.indexOf(mode) + 1) % modes.length])}>
      <Icon />{label && modeLabels[mode]}
    </button>
  );
}

export function PlayerBar() {
  const p = usePlayer();
  const dialog = useRef<HTMLDialogElement>(null);
  const track = p.track;
  if (!track) return null;
  return (
    <>
      <div className={styles.space} aria-hidden="true" />
      <aside className={styles.bar} aria-label="全局播放器">
        <div className={styles.inner}>
          <Link className={styles.song} href={"/tracks/" + track.id}>
            <div className={styles.art}>
              {track.cover_url ? <TrackArtwork compact src={coverSrc(track)} alt="" /> : <Music2 />}
            </div>
            <div className={styles.meta}>
              <strong>{track.title}</strong>
              <span role="status" data-error={!!p.error}>{p.error || (p.waiting ? "缓冲中…" : track.artist_name)}</span>
            </div>
          </Link>
          <div className={styles.transport}>
            <button className={styles.control} aria-label="上一首" onClick={() => p.skip(-1)}><SkipBack /></button>
            <button className={styles.main} aria-label={p.playing ? "暂停" : "播放"} onClick={p.toggle}>
              {p.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </button>
            <button className={styles.control} aria-label="下一首" onClick={() => p.skip(1)}><SkipForward /></button>
          </div>
          <Timeline />
          <div className={styles.tools}>
            <Mode />
            <Volume />
            <button className={styles.control} aria-label="打开播放队列" onClick={() => dialog.current?.showModal()}>
              <ListMusic /><span>{p.tracks.length}</span>
            </button>
          </div>
        </div>
      </aside>
      <dialog className={styles.panel} ref={dialog} aria-label="播放队列"
        onClick={e => { if (e.target === dialog.current) dialog.current?.close(); }}>
        <section>
          <div className={styles.heading}>
            <h2>播放队列 <small>{p.index + 1} / {p.tracks.length}</small></h2>
            <button className={styles.control} aria-label="清空队列" onClick={p.clear}><Trash2 />清空</button>
            <button className={styles.control} aria-label="关闭队列" onClick={() => dialog.current?.close()}><X /></button>
          </div>
          <div className={styles.settings}><Mode label /><Volume /></div>
          <ol>
            {p.tracks.map((item, i) => (
              <li key={item.id} data-active={i === p.index}>
                <button className={styles.pick} aria-current={i === p.index} onClick={() => p.playTrack(item, p.tracks)}>
                  {i === p.index && p.playing ? <Pause /> : <Play />}
                  <span className={styles.meta}><strong>{item.title}</strong><span>{item.artist_name}</span></span>
                </button>
                <button className={styles.control} aria-label={"上移 " + item.title} disabled={!i} onClick={() => p.move(i, -1)}><ChevronUp /></button>
                <button className={styles.control} aria-label={"下移 " + item.title} disabled={i === p.tracks.length - 1} onClick={() => p.move(i, 1)}><ChevronDown /></button>
                <button className={styles.control} aria-label={"移除 " + item.title} onClick={() => p.remove(i)}><X /></button>
              </li>
            ))}
          </ol>
        </section>
      </dialog>
    </>
  );
}
