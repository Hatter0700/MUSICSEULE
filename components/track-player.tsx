"use client";

import { ListPlus } from "lucide-react";
import type { CSSProperties } from "react";
import { PauseIcon, PlayIcon } from "@/components/player-icons";
import { usePlayer, usePosition } from "@/components/player-provider";
import { formatTime } from "@/components/player-bar";
import { TrackArtwork } from "@/components/track-artwork";
import { coverSrc } from "@/utils/media";
import { sameTrack, type QueueTrack } from "@/utils/queue";

export function TrackPlayer({ track, related }: { track: QueueTrack; related: QueueTrack[] }) {
  const { title, artist_name: artistName } = track;
  const coverUrl = coverSrc(track);
  const player = usePlayer();
  const active = sameTrack(track, player.track);
  const position = usePosition(player.audio);
  const currentTime = active ? position.time : 0;
  const duration = active ? position.duration : 0;
  const isPlaying = active && player.playing;
  const isLoadingAudio = active && player.waiting;
  const audioError = active && player.error;
  const progress = duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0;
  const playerStyle = { "--player-progress": `${progress}%` } as CSSProperties;

  if (track.status === "blocked") {
    return (
      <div className="track-player track-player-unavailable card">
        <div className="track-player-artwork">
          <TrackArtwork src={coverUrl} alt={`${title} cover`} compact label="TRACK" />
        </div>
        <div className="track-player-meta">
          <p className="track-player-kicker">AUDIO UNAVAILABLE</p>
          <h3>{title}</h3>
          <p>{artistName}</p>
          <p className="track-player-message">这首作品已下架。</p>
        </div>
      </div>
    );
  }

  const statusText = audioError
    ? "播放失败"
    : isLoadingAudio
      ? "缓冲中"
      : isPlaying
        ? "播放中"
        : duration > 0
          ? "准备就绪"
          : "点击播放";

  return (
    <div className={`track-player card ${isPlaying ? "track-player-playing" : ""}`} style={playerStyle}>
      <div className="track-player-artwork">
        <TrackArtwork src={coverUrl} alt={`${title} cover`} compact label="TRACK" />
      </div>

      <div className="track-player-main">
        <div className="track-player-head">
          <div className="track-player-meta">
            <p className="track-player-kicker">{statusText}</p>
            <h3>{title}</h3>
            <p>{artistName}</p>
          </div>

          {track.status === "published" && !player.tracks.some(item => sameTrack(item, track)) && (
            <button className="track-player-add" aria-label="加入队列" title="加入队列" onClick={() => player.append(track)}><ListPlus /></button>
          )}
          <button
            type="button"
            className="track-player-toggle"
            onClick={() => player.playTrack(track, [track, ...related])}
            aria-label={isPlaying ? "暂停播放" : "开始播放"}
          >
            {isPlaying ? <PauseIcon size={28} /> : <PlayIcon size={28} />}
          </button>
        </div>

        <div className="track-player-progress-row">
          <span>{formatTime(currentTime)}</span>
          <input
            type="range"
            min="0"
            max={duration || 0}
            step="0.1"
            value={duration > 0 ? Math.min(currentTime, duration) : 0}
            onChange={(event) => player.seek(event.target.valueAsNumber)}
            className="track-player-progress"
            aria-label="调整播放进度"
            disabled={duration <= 0 || Boolean(audioError)}
          />
          <span>{formatTime(duration)}</span>
        </div>

        {audioError && <p className="track-player-message feedback feedback-error">{audioError}</p>}
      </div>
    </div>
  );
}
