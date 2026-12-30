"use client";

import { useRef, useState, type CSSProperties } from "react";
import { PauseIcon, PlayIcon } from "@/components/player-icons";
import { usePlayback, type PlaybackResult } from "@/components/use-playback";
import type { TrackRecord } from "@/utils/supabase/config";
import { TrackArtwork } from "@/components/track-artwork";

type TrackPlayerProps = {
  artistName: string;
  audioUrl?: string | null;
  coverUrl?: string | null;
  track: TrackRecord;
  onResult: (id: number, result: PlaybackResult | null) => void;
  title: string;
};

function formatTime(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return "0:00";
  }

  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);

  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

export function TrackPlayer({ artistName, audioUrl, coverUrl, track, onResult, title }: TrackPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  usePlayback(audioRef, track, onResult);
  const safeAudioUrl = audioUrl?.trim() || null;
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [audioError, setAudioError] = useState("");
  const progress = duration > 0 ? Math.min((currentTime / duration) * 100, 100) : 0;
  const playerStyle = { "--player-progress": `${progress}%` } as CSSProperties;

  const togglePlayback = async () => {
    const audio = audioRef.current;

    if (!audio || !safeAudioUrl) {
      return;
    }

    if (isPlaying) {
      audio.pause();
      return;
    }

    try {
      setAudioError("");

      if (audio.readyState < audio.HAVE_FUTURE_DATA) {
        setIsLoadingAudio(true);
      }

      await audio.play();
    } catch {
      setIsLoadingAudio(false);
      setIsPlaying(false);
      setAudioError("浏览器暂时无法开始播放，请再次点击播放或检查音频文件。");
    }
  };

  const handleProgressChange = (value: string) => {
    const audio = audioRef.current;
    const nextTime = Number(value);

    if (!audio || !Number.isFinite(nextTime)) {
      return;
    }

    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleEnded = () => {
    const audio = audioRef.current;

    setIsPlaying(false);
    setIsLoadingAudio(false);
    setCurrentTime(0);

    if (audio) {
      audio.currentTime = 0;
    }
  };

  if (!safeAudioUrl) {
    return (
      <div className="track-player track-player-unavailable card">
        <div className="track-player-artwork">
          <TrackArtwork src={coverUrl} alt={`${title} cover`} compact label="TRACK" />
        </div>
        <div className="track-player-meta">
          <p className="track-player-kicker">AUDIO UNAVAILABLE</p>
          <h3>{title}</h3>
          <p>{artistName}</p>
          <p className="track-player-message">这首作品暂时没有可播放的音频文件。</p>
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
          : "读取音频";

  return (
    <div className={`track-player card ${isPlaying ? "track-player-playing" : ""}`} style={playerStyle}>
      <audio
        ref={audioRef}
        className="track-player-audio"
        preload="metadata"
        src={safeAudioUrl}
        onLoadStart={() => setIsLoadingAudio(true)}
        onLoadedMetadata={(event) => {
          setDuration(event.currentTarget.duration || 0);
          setIsLoadingAudio(false);
        }}
        onDurationChange={(event) => setDuration(event.currentTarget.duration || 0)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onCanPlay={() => setIsLoadingAudio(false)}
        onWaiting={() => setIsLoadingAudio(true)}
        onPlaying={() => {
          setIsPlaying(true);
          setIsLoadingAudio(false);
          setAudioError("");
        }}
        onPause={() => setIsPlaying(false)}
        onEnded={handleEnded}
        onError={() => {
          setIsLoadingAudio(false);
          setIsPlaying(false);
          setAudioError("音频加载失败，请稍后重试，或联系音乐人重新上传文件。");
        }}
      />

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

          <button
            type="button"
            className="track-player-toggle"
            onClick={togglePlayback}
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
            onChange={(event) => handleProgressChange(event.target.value)}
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
