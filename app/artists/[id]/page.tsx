"use client";

import { coverSrc } from "@/utils/media";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { StatusTag } from "@/components/status-tag";
import { TrackCard } from "@/components/track-card";
import { createClient } from "@/utils/supabase/client";
import type { TrackPlayStatsRecord, TrackRatingRecord, TrackRecord } from "@/utils/supabase/config";

type ArtistTrack = TrackRecord & {
  ratingAverage: number | null;
  ratingCount: number;
  playCount: number;
  uniqueListenerCount: number;
};

function formatScore(value: number | null) {
  return value === null ? "暂无评分" : `${value.toFixed(1)} / 10`;
}

function getArtistName(tracks: TrackRecord[]) {
  return tracks[0]?.artist_name ?? "未知音乐人";
}

export default function ArtistPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [supabase] = useState(() => createClient());
  const [tracks, setTracks] = useState<TrackRecord[]>([]);
  const [ratings, setRatings] = useState<TrackRatingRecord[]>([]);
  const [playStats, setPlayStats] = useState<TrackPlayStatsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [trackError, setTrackError] = useState("");

  useEffect(() => {
    const loadArtist = async () => {
      setLoading(true);
      setTrackError("");

      const { data: trackData, error } = await supabase
        .from("tracks")
        .select("id, title, artist_name, description, cover_url, audio_url, audio_version, status, created_at, created_by")
        .eq("created_by", id)
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (error) {
        setTracks([]);
        setRatings([]);
        setPlayStats([]);
        setTrackError(error.message);
        setLoading(false);
        return;
      }

      const nextTracks = (trackData ?? []) as TrackRecord[];
      const trackIds = nextTracks.map((track) => track.id);

      if (trackIds.length === 0) {
        setTracks([]);
        setRatings([]);
        setPlayStats([]);
        setLoading(false);
        return;
      }

      const [ratingsResult, playStatsResult] = await Promise.all([
        supabase
          .from("track_ratings")
          .select("id, track_id, user_id, score, created_at, updated_at")
          .in("track_id", trackIds),
        supabase
          .from("track_play_stats")
          .select("track_id, play_count, unique_listener_count")
          .in("track_id", trackIds),
      ]);

      setTracks(nextTracks);
      setRatings((ratingsResult.data ?? []) as TrackRatingRecord[]);
      setPlayStats((playStatsResult.data ?? []) as TrackPlayStatsRecord[]);
      setTrackError(ratingsResult.error?.message ?? playStatsResult.error?.message ?? "");
      setLoading(false);
    };

    void loadArtist();
  }, [id, supabase]);

  const ratingMap = new Map<number, TrackRatingRecord[]>();
  ratings.forEach((rating) => {
    const current = ratingMap.get(rating.track_id) ?? [];
    current.push(rating);
    ratingMap.set(rating.track_id, current);
  });

  const playStatsMap = new Map<number, TrackPlayStatsRecord>();
  playStats.forEach((stats) => {
    playStatsMap.set(stats.track_id, stats);
  });

  const artistTracks: ArtistTrack[] = tracks.map((track) => {
    const trackRatings = ratingMap.get(track.id) ?? [];
    const average =
      trackRatings.length === 0
        ? null
        : trackRatings.reduce((sum, rating) => sum + Number(rating.score), 0) / trackRatings.length;
    const stats = playStatsMap.get(track.id);

    return {
      ...track,
      ratingAverage: average,
      ratingCount: trackRatings.length,
      playCount: Number(stats?.play_count ?? 0),
      uniqueListenerCount: Number(stats?.unique_listener_count ?? 0),
    };
  });

  const artistName = getArtistName(tracks);
  const totalPlays = artistTracks.reduce((sum, track) => sum + track.playCount, 0);
  const totalRatings = artistTracks.reduce((sum, track) => sum + track.ratingCount, 0);
  const weightedRating =
    totalRatings === 0
      ? null
      : artistTracks.reduce(
          (sum, track) => sum + (track.ratingAverage ?? 0) * track.ratingCount,
          0
        ) / totalRatings;

  return (
    <>
      <main className="artist-shell">
        <div className="ambient ambient-left" />
        <div className="ambient ambient-right" />
        <div className="grid-lines" aria-hidden="true" />

        <div className="artist-stack">
          <Link href="/" className="back-link">
            返回首页
          </Link>

          <section className="artist-hero">
            <div className="hero-copy">
              <p className="eyebrow">ARTIST PROFILE</p>
              <h1>{artistName}</h1>
              <p className="artist-id">音乐人 ID：{id}</p>
              <p className="hero-text">
                这里收集该音乐人在 MUSICSEULE 上已经公开发布的作品，方便听众从一首歌继续听见更多创作。
              </p>
            </div>

            <div className="metrics-grid">
              <div className="metric-card metric-card-strong">
                <span>公开作品</span>
                <strong>{artistTracks.length}</strong>
              </div>
              <div className="metric-card">
                <span>累计播放</span>
                <strong>{totalPlays}</strong>
              </div>
              <div className="metric-card">
                <span>平均评分</span>
                <strong>{formatScore(weightedRating)}</strong>
              </div>
              <div className="metric-card">
                <span>评分人数</span>
                <strong>{totalRatings}</strong>
              </div>
            </div>
          </section>

          {loading ? (
            <section className="status-panel state-panel">
              <p className="eyebrow">LOADING</p>
              <h2>正在读取音乐人主页</h2>
              <p>作品、播放和评分数据正在同步。</p>
              <div className="track-skeleton-grid" aria-label="正在加载音乐人作品">
                {Array.from({ length: 3 }).map((_, skeletonIndex) => (
                  <div key={skeletonIndex} className="track-skeleton-card card">
                    <div className="track-skeleton-cover skeleton" />
                    <div className="track-skeleton-line skeleton" />
                    <div className="track-skeleton-line track-skeleton-line-short skeleton" />
                  </div>
                ))}
              </div>
            </section>
          ) : trackError ? (
            <section className="status-panel state-panel feedback feedback-error">
              <p className="eyebrow">LOAD ERROR</p>
              <h2>暂时无法读取音乐人作品</h2>
              <p>{trackError}</p>
            </section>
          ) : artistTracks.length === 0 ? (
            <section className="status-panel state-panel">
              <p className="eyebrow">EMPTY</p>
              <h2>这个音乐人暂时没有公开作品</h2>
              <p>如果作品还在草稿或已下架，公开主页不会展示它们。</p>
            </section>
          ) : (
            <section className="tracks-section">
              <div className="section-head">
                <div>
                  <p className="eyebrow">PUBLISHED TRACKS</p>
                  <h2>公开作品</h2>
                </div>
                <StatusTag tone="muted">{artistTracks.length} 首</StatusTag>
              </div>

              <div className="tracks-grid">
                {artistTracks.map((track, index) => (
                  <TrackCard
                    track={track} queue={artistTracks}
                    key={track.id}
                    artistName={track.artist_name}
                    badges={[
                      { label: formatScore(track.ratingAverage), tone: track.ratingAverage === null ? "muted" : "rating" },
                      { label: `${track.playCount} 次播放`, tone: "muted" },
                    ]}
                    coverUrl={coverSrc(track)}
                    description={track.description}
                    href={`/tracks/${track.id}`}
                    metaLabel={new Date(track.created_at).toLocaleDateString()}
                    revealDelayMs={Math.min(index * 45, 360)}
                    title={track.title}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <style jsx>{`
        .artist-shell {
          position: relative;
          overflow: hidden;
          min-height: 100vh;
          max-width: 1280px;
          margin: 0 auto;
          padding: 20px 20px 56px;
        }

        .ambient {
          position: absolute;
          border-radius: 999px;
          filter: blur(90px);
          opacity: 0.42;
          pointer-events: none;
          animation: drift 14s ease-in-out infinite;
        }

        .ambient-left {
          top: 54px;
          left: -90px;
          width: 280px;
          height: 280px;
          background: rgba(242, 108, 79, 0.26);
        }

        .ambient-right {
          right: -110px;
          bottom: 70px;
          width: 340px;
          height: 340px;
          background: rgba(32, 173, 181, 0.16);
          animation-delay: -4s;
        }

        .grid-lines {
          position: absolute;
          inset: 0;
          background-image:
            linear-gradient(rgba(24, 21, 17, 0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(24, 21, 17, 0.04) 1px, transparent 1px);
          background-size: 64px 64px;
          mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.3), transparent 72%);
          pointer-events: none;
        }

        .artist-stack {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 22px;
        }

        .back-link,
        .detail-link {
          color: #7d3d2c;
          text-decoration: none;
        }

        .artist-hero,
        .status-panel,
        .tracks-section,
        .track-card {
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 251, 247, 0.84);
          box-shadow: 0 24px 56px rgba(31, 22, 18, 0.08);
        }

        .artist-hero {
          display: grid;
          grid-template-columns: minmax(0, 1.1fr) minmax(320px, 0.9fr);
          gap: 24px;
          align-items: end;
          padding: 34px;
          border-radius: 32px;
        }

        .eyebrow {
          margin: 0 0 10px;
          color: #a24e37;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        h1,
        h2,
        h3 {
          margin: 0;
          color: #181511;
          letter-spacing: -0.03em;
        }

        h1 {
          font-size: clamp(44px, 7vw, 82px);
          line-height: 0.92;
        }

        h2 {
          font-size: 32px;
        }

        h3 {
          font-size: 28px;
          line-height: 1.08;
        }

        .artist-id,
        .hero-text,
        .status-panel p,
        .track-body p,
        .track-footer {
          color: #5e5851;
          line-height: 1.8;
        }

        .artist-id {
          margin: 18px 0 0;
          word-break: break-all;
        }

        .hero-text {
          max-width: 680px;
          margin: 18px 0 0;
          font-size: 17px;
        }

        .metrics-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
        }

        .metric-card {
          min-height: 112px;
          padding: 18px;
          border-radius: 8px;
          background: rgba(255, 255, 255, 0.74);
          border: 1px solid rgba(28, 28, 28, 0.08);
        }

        .metric-card-strong {
          background: linear-gradient(135deg, #17110e 0%, #3c2920 100%);
          color: #fff7ef;
        }

        .metric-card span {
          display: block;
          color: inherit;
          opacity: 0.72;
          font-size: 13px;
        }

        .metric-card strong {
          display: block;
          margin-top: 12px;
          font-size: 30px;
          line-height: 1.05;
        }

        .status-panel,
        .tracks-section {
          padding: 28px;
          border-radius: 28px;
        }

        .status-panel p:last-child {
          margin: 14px 0 0;
        }

        .section-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 18px;
        }

        .tracks-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          gap: 18px;
        }

        .track-card {
          overflow: hidden;
          border-radius: 24px;
        }

        .cover-shell {
          position: relative;
          overflow: hidden;
          background:
            linear-gradient(160deg, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0.12)),
            linear-gradient(180deg, #1a1311 0%, #3d2c22 100%);
        }

        .cover-image {
          display: block;
          width: 100%;
          aspect-ratio: 1 / 1;
          object-fit: cover;
          object-position: center;
        }

        .track-body {
          display: grid;
          gap: 12px;
          padding: 18px;
        }

        .track-meta {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }

        .track-body p {
          margin: 0;
        }

        .track-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-top: 4px;
        }

        .artist-shell {
          max-width: 1360px;
          padding: 28px 24px 72px;
        }

        .artist-stack {
          max-width: 1280px;
          margin: 0 auto;
        }

        .ambient-left {
          background: rgba(82, 227, 255, 0.18);
        }

        .ambient-right {
          background: rgba(183, 255, 74, 0.12);
        }

        .grid-lines {
          background-image:
            linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
          mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.46), transparent 74%);
        }

        .back-link,
        .detail-link {
          color: #52e3ff;
        }

        .artist-hero,
        .status-panel,
        .tracks-section,
        .track-card {
          border-color: rgba(255, 255, 255, 0.11);
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.24);
          color: #f6fff7;
          backdrop-filter: blur(22px);
        }

        .artist-hero {
          background:
            radial-gradient(circle at 12% 0%, rgba(82, 227, 255, 0.13), transparent 34%),
            radial-gradient(circle at 88% 18%, rgba(183, 255, 74, 0.1), transparent 28%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
        }

        .eyebrow {
          color: #b7ff4a;
        }

        h1,
        h2,
        h3,
        .metric-card strong {
          color: #f6fff7;
        }

        h1 {
          letter-spacing: 0;
          line-height: 1.02;
        }

        .artist-id,
        .hero-text,
        .status-panel p,
        .track-body p,
        .track-footer,
        .metric-card span {
          color: rgba(246, 255, 247, 0.62);
        }

        .metric-card,
        .metric-card-strong {
          border-color: rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          color: #f6fff7;
        }

        .metric-card-strong {
          background:
            radial-gradient(circle at 100% 0%, rgba(183, 255, 74, 0.12), transparent 34%),
            rgba(82, 227, 255, 0.09);
        }

        .cover-shell {
          background: #06090b;
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        .track-card:hover {
          border-color: rgba(82, 227, 255, 0.28);
          box-shadow: 0 34px 90px rgba(0, 0, 0, 0.34);
        }

        @keyframes drift {
          0%,
          100% {
            transform: translate3d(0, 0, 0) scale(1);
          }

          50% {
            transform: translate3d(14px, -18px, 0) scale(1.06);
          }
        }

        @media (max-width: 900px) {
          .artist-hero,
          .metrics-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 640px) {
          .artist-shell {
            padding: 16px 14px 42px;
          }

          .artist-hero,
          .status-panel,
          .tracks-section {
            padding: 22px;
            border-radius: 24px;
          }

          .section-head,
          .track-footer {
            align-items: flex-start;
            flex-direction: column;
          }
        }
      `}</style>
    </>
  );
}
