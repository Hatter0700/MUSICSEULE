"use client";

import { ListPlus, Pause, Play } from "lucide-react";
import { usePlayer } from "@/components/player-provider";
import { sameTrack, type QueueTrack } from "@/utils/queue";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CoverPlaceholder } from "@/components/cover-placeholder";
import { StatusTag } from "@/components/status-tag";

type TrackCardBadge = {
  label: string;
  tone?: "published" | "draft" | "rating" | "muted";
};

type TrackCardProps = {
  track: QueueTrack;
  queue: QueueTrack[];
  impressionId?: number;
  reason?: string;
  exploration?: boolean;
  artistHref?: string;
  artistName: string;
  badges?: TrackCardBadge[];
  className?: string;
  coverUrl?: string | null;
  description?: string | null;
  href: string;
  metaLabel?: string;
  revealDelayMs?: number;
  title: string;
};

export function TrackCard({
  track, queue, impressionId, reason, exploration,
  artistHref,
  artistName,
  badges = [],
  className = "",
  coverUrl,
  description,
  href,
  metaLabel,
  revealDelayMs,
  title,
}: TrackCardProps) {
  const player = usePlayer();
  const playing = sameTrack(track, player.track) && player.playing;
  const cardRef = useRef<HTMLElement | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  const safeTitle = title.trim() || "未命名作品";
  const safeArtistName = artistName.trim() || "未知音乐人";
  const safeDescription = description?.trim() || "这首作品还没有简介，先从声音本身开始。";
  const style =
    revealDelayMs === undefined
      ? undefined
      : ({ "--reveal-delay": `${revealDelayMs}ms` } as CSSProperties);

  useEffect(() => {
    const element = cardRef.current;

    if (!element) {
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion || !("IntersectionObserver" in window)) {
      element.dataset.revealVisible = "true";
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) {
          return;
        }

        element.dataset.revealVisible = "true";
        observer.disconnect();
      },
      {
        rootMargin: "0px 0px -8% 0px",
        threshold: 0.14,
      }
    );

    observer.observe(element);

    return () => observer.disconnect();
  }, []);

  return (
    <article
      ref={cardRef}
      data-impression={impressionId}
      data-exploration={exploration || undefined}
      className={`music-track-card card card-interactive ${className}`.trim()}
      data-reveal
      style={style}
    >
      <div className="music-track-cover">
        {coverUrl && !coverFailed ? (
          <Image unoptimized
            src={coverUrl}
            alt={`${safeTitle} cover`}
            width={900}
            height={900}
            className="music-track-cover-image"
            onError={() => setCoverFailed(true)}
          />
        ) : (
          <CoverPlaceholder compact label="MUSICSEULE" />
        )}

        {!player.tracks.some(item => sameTrack(item, track)) && (
          <button className="music-track-add" title="加入队列" onClick={() => player.append(track)}
            aria-label={`加入队列《${safeTitle}》`}><ListPlus size={20} /></button>
        )}
        <button className="music-track-play" onClick={() => player.playTrack(track, queue)}
          aria-label={`${playing ? "暂停" : "播放"}《${safeTitle}》`}>
          {playing ? <Pause fill="currentColor" size={18} /> : <Play fill="currentColor" size={18} />}
        </button>
      </div>

      <div className="music-track-content">
        {reason && <p className="music-track-reason" aria-label="推荐理由">{reason}</p>}
        {badges.length > 0 && (
          <div className="music-track-badges">
            {badges.map((badge) => (
              <StatusTag key={badge.label} tone={badge.tone ?? "muted"}>
                {badge.label}
              </StatusTag>
            ))}
          </div>
        )}

        <div className="music-track-main">
          <h3>
            <Link className="music-track-name" href={href}>{safeTitle}</Link>
          </h3>
          <p className="music-track-artist">
            音乐人：
            {artistHref ? <Link className="music-artist-name" href={artistHref}>{safeArtistName}</Link> : <span>{safeArtistName}</span>}
          </p>
          <p className="music-track-description">{safeDescription}</p>
        </div>

        <div className="music-track-footer">
          {metaLabel && <span>{metaLabel}</span>}
          <Link href={href} className="btn btn-ghost music-track-detail">
            查看详情
          </Link>
        </div>
      </div>
    </article>
  );
}
