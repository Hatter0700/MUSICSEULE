"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CoverPlaceholder } from "@/components/cover-placeholder";
import { StatusTag } from "@/components/status-tag";
import { TrackCard } from "@/components/track-card";
import { getSafeUser, getViewerRole } from "@/utils/supabase/auth";
import { createClient } from "@/utils/supabase/client";
import type {
  TrackPlayStatsRecord,
  TrackRatingRecord,
  TrackRecommendationScoreRecord,
  TrackRecord,
} from "@/utils/supabase/config";

type Viewer = {
  id: string;
  email: string;
  role: "listener" | "artist";
} | null;

type TrackWithRecommendation = TrackRecord & {
  ratingAverage: number | null;
  ratingCount: number;
  playCount: number;
  uniqueListenerCount: number;
  commentCount: number;
  playlistAddCount: number;
  impressionCount: number;
  bayesianQualityScore: number;
  engagementScore: number;
  freshnessScore: number;
  discoveryBoostScore: number;
  explorationScore: number;
  recommendationScore: number;
};

type HomePageClientProps = {
  initialIsAdmin: boolean;
  initialArtistId: string;
  initialKeyword: string;
};

const engineModes = [
  {
    label: "Quality Bias",
    shortLabel: "Q",
    description: "评分质量优先",
    color: "#b7ff4a",
  },
  {
    label: "Exploration",
    shortLabel: "X",
    description: "提高长尾探索",
    color: "#52e3ff",
  },
  {
    label: "Fresh Signal",
    shortLabel: "F",
    description: "新作品冷启动",
    color: "#ff5db1",
  },
];

function DiscoveryEngine() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef({ x: 0.5, y: 0.5 });
  const [modeIndex, setModeIndex] = useState(0);
  const mode = engineModes[modeIndex];

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    let animationFrame = 0;
    let width = 0;
    let height = 0;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(Math.floor(width * pixelRatio), 1);
      canvas.height = Math.max(Math.floor(height * pixelRatio), 1);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    };

    const render = (time: number) => {
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#06090b";
      context.fillRect(0, 0, width, height);

      const gradient = context.createRadialGradient(
        width * (0.18 + pointerRef.current.x * 0.18),
        height * (0.22 + pointerRef.current.y * 0.1),
        0,
        width * 0.45,
        height * 0.25,
        width * 0.78
      );
      gradient.addColorStop(0, `${mode.color}33`);
      gradient.addColorStop(0.48, "rgba(82, 227, 255, 0.08)");
      gradient.addColorStop(1, "rgba(6, 9, 11, 0)");
      context.fillStyle = gradient;
      context.fillRect(0, 0, width, height);

      const lineCount = 34 + modeIndex * 8;
      const amplitude = 18 + modeIndex * 7;
      const frequency = 0.013 + modeIndex * 0.004;

      for (let index = 0; index < lineCount; index += 1) {
        const progress = index / Math.max(lineCount - 1, 1);
        const yBase = height * (0.18 + progress * 0.68);
        const hueShift = Math.sin(time * 0.001 + index * 0.7) * 0.5 + 0.5;

        context.beginPath();
        for (let x = 0; x <= width; x += 12) {
          const pointerPull = (pointerRef.current.x - 0.5) * 28 * Math.sin(progress * Math.PI);
          const wave =
            Math.sin(x * frequency + time * 0.0018 + index * 0.42) * amplitude * (0.18 + progress * 0.82) +
            Math.cos(x * frequency * 1.8 - time * 0.0012 + index) * 5;
          const y = yBase + wave + pointerPull;

          if (x === 0) {
            context.moveTo(x, y);
          } else {
            context.lineTo(x, y);
          }
        }

        context.strokeStyle =
          index % 5 === 0
            ? mode.color
            : `rgba(${80 + hueShift * 120}, ${210 + hueShift * 30}, ${230 + hueShift * 25}, ${0.11 + progress * 0.16})`;
        context.lineWidth = index % 5 === 0 ? 1.4 : 0.8;
        context.stroke();
      }

      context.fillStyle = "rgba(255, 255, 255, 0.08)";
      for (let index = 0; index < 44; index += 1) {
        const x = (Math.sin(index * 19.17 + time * 0.0004) * 0.5 + 0.5) * width;
        const y = (Math.cos(index * 11.31 + time * 0.0006) * 0.5 + 0.5) * height;
        const radius = index % 7 === 0 ? 2.1 : 1.2;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
      }

      animationFrame = requestAnimationFrame(render);
    };

    resize();
    animationFrame = requestAnimationFrame(render);
    window.addEventListener("resize", resize);

    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(animationFrame);
    };
  }, [mode.color, modeIndex]);

  return (
    <button
      type="button"
      className="engine-panel"
      onClick={() => setModeIndex((current) => (current + 1) % engineModes.length)}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        pointerRef.current = {
          x: (event.clientX - rect.left) / rect.width,
          y: (event.clientY - rect.top) / rect.height,
        };
      }}
    >
      <canvas ref={canvasRef} className="engine-canvas" aria-hidden="true" />
      <span className="engine-grid" aria-hidden="true" />
      <span className="engine-content">
        <span className="engine-kicker">CLICK TO TUNE</span>
        <strong>{mode.label}</strong>
        <span>{mode.description}</span>
      </span>
      <span className="engine-badge">{mode.shortLabel}</span>

      <style jsx>{`
        .engine-panel {
          position: relative;
          overflow: hidden;
          display: block;
          width: 100%;
          min-height: 280px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 16px;
          background: #06090b;
          color: #f8fff8;
          cursor: pointer;
          text-align: left;
          box-shadow: 0 24px 80px rgba(6, 9, 11, 0.28);
          isolation: isolate;
        }

        .engine-panel:hover {
          transform: translateY(-2px);
          box-shadow: 0 30px 90px rgba(6, 9, 11, 0.36);
        }

        .engine-canvas,
        .engine-grid {
          position: absolute;
          inset: 0;
        }

        .engine-canvas {
          width: 100%;
          height: 100%;
        }

        .engine-grid {
          z-index: 1;
          background-image:
            linear-gradient(rgba(255, 255, 255, 0.06) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255, 255, 255, 0.06) 1px, transparent 1px);
          background-size: 28px 28px;
          mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.9), transparent 80%);
          pointer-events: none;
        }

        .engine-content {
          position: absolute;
          z-index: 2;
          left: 20px;
          bottom: 18px;
          display: grid;
          gap: 7px;
        }

        .engine-kicker {
          color: rgba(248, 255, 248, 0.58);
          font-size: 11px;
          font-weight: 800;
          letter-spacing: 0.18em;
        }

        .engine-content strong {
          font-size: 28px;
          letter-spacing: -0.04em;
          line-height: 1;
        }

        .engine-content span:last-child {
          color: rgba(248, 255, 248, 0.68);
          font-size: 14px;
        }

        .engine-badge {
          position: absolute;
          z-index: 2;
          top: 18px;
          right: 18px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 44px;
          height: 44px;
          border-radius: 999px;
          color: #06100b;
          background: ${mode.color};
          font-family: var(--font-mono);
          font-weight: 900;
          box-shadow: 0 0 0 8px rgba(255, 255, 255, 0.08);
        }

        @media (max-width: 720px) {
          .engine-panel {
            min-height: 220px;
          }
        }
      `}</style>
    </button>
  );
}

export function HomePageClient({
  initialIsAdmin,
  initialArtistId,
  initialKeyword,
}: HomePageClientProps) {
  const [supabase] = useState(() => createClient());
  const recordedImpressionIds = useRef<Set<number>>(new Set());
  const [viewer, setViewer] = useState<Viewer>(null);
  const [loadingViewer, setLoadingViewer] = useState(true);
  const [tracks, setTracks] = useState<TrackWithRecommendation[]>([]);
  const [loadingTracks, setLoadingTracks] = useState(true);
  const [trackMessage, setTrackMessage] = useState("");
  const [selectedFeaturedId, setSelectedFeaturedId] = useState<number | null>(null);
  const isAdminViewer = Boolean(viewer && initialIsAdmin);

  useEffect(() => {
    const loadViewer = async () => {
      const { user } = await getSafeUser(supabase);

      if (!user) {
        setViewer(null);
        setLoadingViewer(false);
        return;
      }

      const { role } = await getViewerRole(supabase, user);

      setViewer({
        id: user.id,
        email: user.email ?? "",
        role,
      });
      setLoadingViewer(false);
    };

    void loadViewer();
  }, [supabase]);

  useEffect(() => {
    const loadTracks = async () => {
      let tracksResponse;
      let ratingsResponse;
      let playStatsResponse;
      let recommendationResponse;

      try {
        [tracksResponse, recommendationResponse, ratingsResponse, playStatsResponse] = await Promise.all([
          supabase
            .from("tracks")
            .select(
              "id, title, artist_name, description, cover_url, audio_url, status, created_at, created_by"
            )
            .eq("status", "published")
            .order("created_at", { ascending: false }),
          supabase
            .from("track_recommendation_scores")
            .select(
              "track_id, average_score, rating_count, play_count, unique_listener_count, comment_count, playlist_add_count, impression_count, bayesian_quality_score, engagement_score, freshness_score, discovery_boost_score, exploration_score, recommendation_score"
            ),
          supabase
            .from("track_ratings")
            .select("id, track_id, user_id, score, created_at, updated_at"),
          supabase
            .from("track_play_stats")
            .select("track_id, play_count, unique_listener_count"),
        ]);
      } catch (error) {
        setTrackMessage(
          error instanceof Error
            ? `暂时无法连接作品数据：${error.message}`
            : "暂时无法连接作品数据，请检查网络或稍后重试。"
        );
        setLoadingTracks(false);
        return;
      }

      if (tracksResponse.error) {
        setTrackMessage("暂时无法读取作品列表，请检查 Supabase 配置或稍后重试。");
        setLoadingTracks(false);
        return;
      }

      if (ratingsResponse.error) {
        setTrackMessage(`评分数据暂时不可用：${ratingsResponse.error.message}`);
        setLoadingTracks(false);
        return;
      }

      if (playStatsResponse.error) {
        setTrackMessage(`播放统计暂时不可用：${playStatsResponse.error.message}`);
        setLoadingTracks(false);
        return;
      }

      if (recommendationResponse.error) {
        setTrackMessage(`推荐排序暂时不可用：${recommendationResponse.error.message}`);
        setLoadingTracks(false);
        return;
      }

      const ratingMap = new Map<number, TrackRatingRecord[]>();
      const playStatsMap = new Map<number, TrackPlayStatsRecord>();

      ((ratingsResponse.data ?? []) as TrackRatingRecord[]).forEach((rating) => {
        const current = ratingMap.get(rating.track_id) ?? [];
        current.push(rating);
        ratingMap.set(rating.track_id, current);
      });

      ((playStatsResponse.data ?? []) as TrackPlayStatsRecord[]).forEach((stats) => {
        playStatsMap.set(stats.track_id, stats);
      });

      const recommendationMap = new Map<number, TrackRecommendationScoreRecord>();
      ((recommendationResponse.data ?? []) as TrackRecommendationScoreRecord[]).forEach((score) => {
        recommendationMap.set(score.track_id, score);
      });

      const nextTracks = ((tracksResponse.data ?? []) as TrackRecord[]).map((track) => {
        const ratings = ratingMap.get(track.id) ?? [];
        const playStats = playStatsMap.get(track.id);
        const recommendation = recommendationMap.get(track.id);
        const average =
          ratings.length === 0
            ? null
            : ratings.reduce((sum, rating) => sum + Number(rating.score), 0) / ratings.length;

        return {
          ...track,
          ratingAverage: average,
          ratingCount: ratings.length,
          playCount: Number(playStats?.play_count ?? 0),
          uniqueListenerCount: Number(playStats?.unique_listener_count ?? 0),
          commentCount: Number(recommendation?.comment_count ?? 0),
          playlistAddCount: Number(recommendation?.playlist_add_count ?? 0),
          impressionCount: Number(recommendation?.impression_count ?? 0),
          bayesianQualityScore: Number(recommendation?.bayesian_quality_score ?? 0),
          engagementScore: Number(recommendation?.engagement_score ?? 0),
          freshnessScore: Number(recommendation?.freshness_score ?? 0),
          discoveryBoostScore: Number(recommendation?.discovery_boost_score ?? 0),
          explorationScore: Number(recommendation?.exploration_score ?? 0),
          recommendationScore: Number(recommendation?.recommendation_score ?? 0),
        };
      });

      setTracks(nextTracks);
      setLoadingTracks(false);
    };

    void loadTracks();
  }, [supabase]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setViewer(null);
  };

  const keyword = initialKeyword.trim().toLowerCase();
  const artistId = initialArtistId.trim().toLowerCase();
  const hasActiveFilters = Boolean(initialKeyword || initialArtistId);

  const filteredTracks = useMemo(() => {
    const matchedTracks = tracks.filter((track) => {
      const matchesKeyword = keyword ? track.title.toLowerCase().includes(keyword) : true;
      const matchesArtistId = artistId ? track.created_by.toLowerCase().includes(artistId) : true;

      return matchesKeyword && matchesArtistId;
    });

    const sortedTracks = [...matchedTracks].sort((left, right) => {
      if (right.recommendationScore !== left.recommendationScore) {
        return right.recommendationScore - left.recommendationScore;
      }

      return new Date(right.created_at).getTime() - new Date(left.created_at).getTime();
    });

    if (hasActiveFilters) {
      return sortedTracks;
    }

    const topArtistCounts = new Map<string, number>();
    const promoted: TrackWithRecommendation[] = [];
    const delayed: TrackWithRecommendation[] = [];

    sortedTracks.forEach((track) => {
      if (promoted.length >= 20) {
        delayed.push(track);
        return;
      }

      const artistCount = topArtistCounts.get(track.created_by) ?? 0;
      if (artistCount >= 2) {
        delayed.push(track);
        return;
      }

      topArtistCounts.set(track.created_by, artistCount + 1);
      promoted.push(track);
    });

    return [...promoted, ...delayed];
  }, [artistId, hasActiveFilters, keyword, tracks]);

  useEffect(() => {
    if (loadingTracks || filteredTracks.length === 0) {
      return;
    }

    const visibleTracks = filteredTracks.filter((track) => !recordedImpressionIds.current.has(track.id));

    if (visibleTracks.length === 0) {
      return;
    }

    visibleTracks.forEach((track) => recordedImpressionIds.current.add(track.id));

    void supabase.from("track_impressions").insert(
      visibleTracks.map((track) => ({
        track_id: track.id,
        user_id: viewer?.id ?? null,
        source: hasActiveFilters ? "search" : "home",
      }))
    );
  }, [filteredTracks, hasActiveFilters, loadingTracks, supabase, viewer?.id]);

  const featuredTracks = useMemo(() => {
    return filteredTracks.slice(0, 3);
  }, [filteredTracks]);

  const featuredTrack =
    featuredTracks.find((track) => track.id === selectedFeaturedId) ?? featuredTracks[0] ?? null;

  const trackCountLabel = loadingTracks ? "--" : String(filteredTracks.length).padStart(2, "0");
  const artistCountLabel = loadingTracks
    ? "--"
    : String(new Set(filteredTracks.map((track) => track.artist_name)).size).padStart(2, "0");
  const ratedCountLabel = loadingTracks
    ? "--"
    : String(filteredTracks.filter((track) => track.ratingAverage !== null).length).padStart(2, "0");
  const playCountLabel = loadingTracks
    ? "--"
    : String(filteredTracks.reduce((sum, track) => sum + track.playCount, 0)).padStart(2, "0");

  useEffect(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));

    if (elements.length === 0) {
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      elements.forEach((element) => {
        element.dataset.revealVisible = "true";
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) {
            return;
          }

          const target = entry.target as HTMLElement;
          target.dataset.revealVisible = "true";
          observer.unobserve(target);
        });
      },
      {
        rootMargin: "0px 0px -8% 0px",
        threshold: 0.16,
      }
    );

    elements.forEach((element, index) => {
      if (!element.style.getPropertyValue("--reveal-delay")) {
        element.style.setProperty("--reveal-delay", `${Math.min(index * 55, 260)}ms`);
      }
      observer.observe(element);
    });

    return () => observer.disconnect();
  }, [featuredTrack?.id, filteredTracks.length, hasActiveFilters, loadingTracks]);

  return (
    <>
      <main className="home-shell">
        <div className="ambient ambient-left" />
        <div className="ambient ambient-right" />

        <header className="topbar page-container page-container-wide" data-reveal>
          <div className="brand-block">
            <Link href="/" className="brand-link">
              MUSICSEULE
            </Link>
            <p className="brand-subtitle">独立作品发布、发现与聆听都在同一条简洁链路里完成。</p>
          </div>

          <nav className="topnav">
            <Link href="/" className="nav-chip">
              首页
            </Link>

            {loadingViewer ? (
              <span className="nav-muted">正在检查登录状态...</span>
            ) : viewer ? (
              <>
                {viewer.role === "artist" && (
                  <>
                    <Link href="/upload" className="nav-chip nav-chip-primary">
                      上传音乐
                    </Link>
                    <Link href="/my-tracks" className="nav-chip">
                      我的作品
                    </Link>
                    {isAdminViewer && (
                      <Link href="/admin" className="nav-chip nav-chip-admin">
                        后台入口
                      </Link>
                    )}
                  </>
                )}
                <Link href="/playlists" className="nav-chip">
                  我的歌单
                </Link>
                <span className="role-chip">{viewer.role === "artist" ? "音乐人模式" : "普通用户"}</span>
                <button type="button" onClick={handleSignOut} className="nav-button">
                  退出登录
                </button>
              </>
            ) : (
              <Link href="/login" className="nav-chip nav-chip-primary">
                登录 / 注册
              </Link>
            )}
          </nav>
        </header>

        <section className="hero-grid page-container page-container-wide" data-reveal>
          <div className="hero-copy" data-reveal>
            <div className="hero-copy-content">
              <span className="hero-kicker eyebrow-text">MUSICSEULE PLATFORM</span>
              <h1 className="hero-title">
                <span>为中国独立音乐，</span>
                <em>打开新的发现现场。</em>
              </h1>
              <p className="hero-text">
                MUSICSEULE 为独立音乐人建立发布、聆听和推荐入口，让作品不只被流量定义，而是凭质量、互动和新鲜度进入听众的视野。
              </p>

              <div className="hero-actions">
                <Link href={viewer?.role === "artist" ? "/upload" : "/login"} className="hero-primary btn btn-primary">
                  {viewer?.role === "artist" ? "Upload Music" : "Join MUSICSEULE"}
                </Link>
                <Link href="#tracks" className="hero-secondary btn btn-secondary">
                  Explore Tracks
                </Link>
                {isAdminViewer && (
                  <Link href="/admin" className="hero-admin btn btn-ghost">
                    Admin Console
                  </Link>
                )}
              </div>

              <div className="hero-proof" aria-label="平台能力">
                <span>Quality-first ranking</span>
                <span>Creator publishing</span>
                <span>Listener feedback</span>
              </div>
            </div>

            <DiscoveryEngine />

            <div className="stats-row" data-reveal>
              <div className="stat-card card">
                <span className="stat-value">{trackCountLabel}</span>
                <span className="stat-label">当前结果数</span>
              </div>
              <div className="stat-card card">
                <span className="stat-value">{artistCountLabel}</span>
                <span className="stat-label">音乐人数</span>
              </div>
              <div className="stat-card card">
                <span className="stat-value">{ratedCountLabel}</span>
                <span className="stat-label">已有评分作品</span>
              </div>
              <div className="stat-card card">
                <span className="stat-value">{playCountLabel}</span>
                <span className="stat-label">累计播放</span>
              </div>
            </div>
          </div>

          <aside className="hero-rail" data-reveal>
            <div className={`rail-card card algorithm-card ${hasActiveFilters ? "filter-card-active" : ""}`}>
              <div className="rail-head">
                <span className="rail-tag">{hasActiveFilters ? "FILTER ACTIVE" : "DISCOVERY ENGINE"}</span>
                <span className="rail-dot" />
              </div>
              {hasActiveFilters ? (
                <>
                  <p className="rail-title">筛选正在重排作品池</p>
                  <div className="filter-chip-list">
                    <span>{initialKeyword ? `歌曲名：${initialKeyword}` : "歌曲名：全部"}</span>
                    <span>{initialArtistId ? `音乐人 ID：${initialArtistId}` : "音乐人 ID：全部"}</span>
                  </div>
                  <Link href="/" className="filter-reset-link">
                    清除筛选
                  </Link>
                </>
              ) : (
                <>
                  <div className="formula-board" aria-label="推荐分公式">
                    <span className="formula-symbol">R</span>
                    <span className="formula-equals">=</span>
                    <span className="formula-term">0.45Q</span>
                    <span className="formula-plus">+</span>
                    <span className="formula-term">0.20E</span>
                    <span className="formula-plus">+</span>
                    <span className="formula-term">0.15D</span>
                    <span className="formula-plus">+</span>
                    <span className="formula-term">0.10F</span>
                    <span className="formula-plus">+</span>
                    <span className="formula-term">0.10X</span>
                  </div>
                  <p className="rail-copy">
                    不让高质量的新音乐只在沉默里等待共振，MUSICSEULE 用算法为它们迎接来自听众的第一道回声。
                  </p>
                  <div className="algorithm-legend">
                    <span>Q 质量</span>
                    <span>E 互动</span>
                    <span>D 低曝光</span>
                    <span>F 新鲜度</span>
                    <span>X 探索</span>
                  </div>
                </>
              )}
            </div>

            <div className="rail-card card featured-card">
              <div className="rail-head">
                <span className="rail-tag">FEATURED SIGNAL</span>
                <span className="rail-dot rail-dot-soft" />
              </div>

              {featuredTrack ? (
                <div className="featured-spotlight">
                  <div className="featured-cover">
                    {featuredTrack.cover_url ? (
                      <Image
                        src={featuredTrack.cover_url}
                        alt={`${featuredTrack.title} cover`}
                        width={640}
                        height={640}
                        className="featured-cover-image"
                      />
                    ) : (
                      <CoverPlaceholder label="FEATURED" />
                    )}
                  </div>
                  <div className="featured-body">
                    <div className="featured-tags">
                      <Link href={`/artists/${featuredTrack.created_by}`} className="artist-link tag-link-reset">
                        <StatusTag tone="muted">{featuredTrack.artist_name}</StatusTag>
                      </Link>
                      {featuredTrack.ratingAverage === null ? (
                        <StatusTag tone="muted">暂无评分</StatusTag>
                      ) : (
                        <StatusTag tone="rating">
                          {featuredTrack.ratingAverage.toFixed(1)} / 10
                        </StatusTag>
                      )}
                      <StatusTag tone="muted">{featuredTrack.playCount} 次播放</StatusTag>
                    </div>
                    <h2>{featuredTrack.title}</h2>
                    <p>{featuredTrack.description || "这首歌已经进入首页精选区，正在等待更多用户听见它。"}</p>
                    <div className="preview-player" aria-label="精选歌曲预览">
                      <span className="preview-play" aria-hidden="true">
                        ▶
                      </span>
                      <span className="preview-wave" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="preview-meta">Featured Track</span>
                    </div>
                    <Link href={`/tracks/${featuredTrack.id}`} className="featured-link">
                      查看详情
                    </Link>
                  </div>
                </div>
              ) : (
                <p className="rail-copy">当前还没有可用于首页精选的作品。</p>
              )}

              {featuredTracks.length > 1 && (
                <div className="mini-list">
                  {featuredTracks.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      className={`mini-item ${featuredTrack?.id === track.id ? "mini-item-active" : ""}`}
                      onClick={() => setSelectedFeaturedId(track.id)}
                    >
                      <span>{track.title}</span>
                      <small>{track.ratingAverage === null ? "暂无评分" : track.ratingAverage.toFixed(1)}</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </section>

        <section className="status-banner">
          <div>
            <p className="section-label">NOW PLAYING</p>
            <h2 className="section-title">平台状态</h2>
          </div>

          {loadingViewer ? (
            <p className="status-copy">正在检查登录状态...</p>
          ) : viewer ? (
            <p className="status-copy">
              你已登录为
              <strong>{viewer.role === "artist" ? " 音乐人" : " 普通用户"}</strong>
              ，现在可以继续浏览平台内容
              {viewer.role === "artist" ? "，也可以直接上传或进入后台。" : "。"}
            </p>
          ) : (
            <p className="status-copy">你当前还没有登录，可以先浏览歌曲，也可以登录后上传、评分或进入后台。</p>
          )}
        </section>

        <section className="product-section page-container page-container-wide" data-reveal>
          <div className="section-head product-section-head">
            <div>
              <p className="section-label">FOR CREATORS AND LISTENERS</p>
              <h2 className="section-title">发布、发现和反馈，被放进同一个清晰流程。</h2>
            </div>
            <Link href={viewer?.role === "artist" ? "/upload" : "/login"} className="btn btn-ghost">
              {viewer?.role === "artist" ? "进入上传工作台" : "选择你的身份"}
            </Link>
          </div>

          <div className="value-grid">
            <article className="value-card card card-interactive" data-reveal>
              <span className="value-index">01</span>
              <h3>让作品拥有正式入口</h3>
              <p>音乐人可以上传音频、封面和作品介绍，把新声音以完整的作品形态交给听众。</p>
            </article>
            <article className="value-card card card-interactive" data-reveal>
              <span className="value-index">02</span>
              <h3>让推荐不只追随热度</h3>
              <p>首页排序综合质量、互动、新鲜度和探索价值，让低曝光作品也有被看见的机会。</p>
            </article>
            <article className="value-card card card-interactive" data-reveal>
              <span className="value-index">03</span>
              <h3>让听众参与判断</h3>
              <p>播放、评分、评论和歌单行为会成为作品反馈的一部分，形成更真实的发现现场。</p>
            </article>
          </div>
        </section>

        <section id="tracks" className="tracks-section page-container page-container-wide" data-reveal>
          <div className="section-head">
            <div>
              <p className="section-label">CURATED LIST</p>
              <h2 className="section-title">已发布音乐</h2>
            </div>
            {viewer?.role === "artist" && (
              <div className="artist-actions">
                <Link href="/my-tracks" className="nav-chip">
                  我的作品
                </Link>
                <Link href="/upload" className="nav-chip nav-chip-primary">
                  去上传新作品
                </Link>
              </div>
            )}
          </div>

          {loadingTracks ? (
            <div className="track-skeleton-grid" aria-label="正在加载歌曲列表">
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="track-skeleton-card card"
                  data-reveal
                  style={{ "--reveal-delay": `${index * 45}ms` } as CSSProperties}
                >
                  <div className="track-skeleton-cover skeleton" />
                  <div className="track-skeleton-line skeleton" />
                  <div className="track-skeleton-line track-skeleton-line-short skeleton" />
                </div>
              ))}
            </div>
          ) : trackMessage ? (
            <div className="state-panel feedback feedback-error">
              <p className="section-label">LOAD ERROR</p>
              <h3>作品列表暂时不可用</h3>
              <p>{trackMessage}</p>
            </div>
          ) : filteredTracks.length === 0 ? (
            <div className="empty-state state-panel">
              <p className="section-label">EMPTY RESULT</p>
              <h3>当前条件下没有找到作品</h3>
              <p className="section-note">换一个搜索关键词，或回到全部作品继续发现新的声音。</p>
              <div className="empty-actions">
                <Link href="/" className="btn btn-secondary">
                  返回全部作品
                </Link>
                <Link href={viewer?.role === "artist" ? "/upload" : "/login"} className="btn btn-ghost">
                  {viewer?.role === "artist" ? "上传新作品" : "登录后发布作品"}
                </Link>
              </div>
            </div>
          ) : (
            <div className="tracks-grid">
              {filteredTracks.map((track, index) => (
                <TrackCard
                  key={track.id}
                  artistHref={`/artists/${track.created_by}`}
                  artistName={track.artist_name}
                  badges={[
                    {
                      label:
                        track.ratingAverage === null
                          ? "暂无评分"
                          : `${track.ratingAverage.toFixed(1)} / 10 · ${track.ratingCount} 人评分`,
                      tone: track.ratingAverage === null ? "muted" : "rating",
                    },
                    { label: `${track.playCount} 次播放`, tone: "muted" },
                  ]}
                  coverUrl={track.cover_url}
                  description={track.description}
                  href={`/tracks/${track.id}`}
                  metaLabel={new Date(track.created_at).toLocaleDateString()}
                  revealDelayMs={Math.min(index * 45, 360)}
                  title={track.title}
                />
              ))}
            </div>
          )}
        </section>

        <section className="final-cta page-container page-container-wide card" data-reveal>
          <div>
            <p className="section-label">READY FOR THE NEXT SOUND</p>
            <h2>新的听众和新的作品，可以从这里相遇。</h2>
            <p>
              继续浏览已经发布的音乐，或以音乐人身份上传你的下一首作品。MUSICSEULE 会把发现、播放和反馈连接起来。
            </p>
          </div>
          <div className="final-actions">
            <Link href="#tracks" className="btn btn-secondary">
              Explore Tracks
            </Link>
            <Link href={viewer?.role === "artist" ? "/upload" : "/login"} className="btn btn-primary">
              {viewer?.role === "artist" ? "Upload Music" : "Start Publishing"}
            </Link>
          </div>
        </section>
      </main>

      <style jsx>{`
        .home-shell {
          position: relative;
          overflow: hidden;
          min-height: 100vh;
          max-width: none;
          margin: 0;
          padding: 18px var(--page-gutter) 72px;
        }

        [data-reveal] {
          opacity: 0;
          transform: translateY(18px);
          transition:
            opacity 420ms ease,
            transform 420ms ease;
          transition-delay: var(--reveal-delay, 0ms);
          will-change: opacity, transform;
        }

        [data-reveal][data-reveal-visible="true"] {
          opacity: 1;
          transform: translateY(0);
        }

        .ambient {
          position: absolute;
          border-radius: 999px;
          filter: blur(120px);
          opacity: 0.16;
          pointer-events: none;
          animation: drift 14s ease-in-out infinite;
        }

        .ambient-left {
          top: 120px;
          left: 8%;
          width: 420px;
          height: 180px;
          background: rgba(82, 227, 255, 0.16);
        }

        .ambient-right {
          right: 6%;
          top: 520px;
          width: 360px;
          height: 180px;
          background: rgba(183, 255, 74, 0.1);
          animation-delay: -4s;
        }

        .topbar,
        .hero-grid,
        .status-banner,
        .track-card,
        .rail-card {
          position: relative;
          z-index: 1;
        }

        .topbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
          flex-wrap: wrap;
          max-width: 1360px;
          margin: 8px auto 0;
          padding: 12px 0;
          border: none;
          border-radius: 0;
          background: transparent;
          box-shadow: none;
          backdrop-filter: none;
        }

        .topbar::before {
          content: "";
          position: absolute;
          inset: -18px -24px auto;
          height: 220px;
          z-index: -1;
          background:
            radial-gradient(circle at 16% 10%, rgba(82, 227, 255, 0.22), transparent 26%),
            linear-gradient(180deg, #050608 0%, rgba(5, 6, 8, 0) 100%);
          pointer-events: none;
        }

        .brand-link {
          color: #f6fff7;
          font-size: clamp(24px, 4vw, 34px);
          font-weight: 850;
          letter-spacing: -0.04em;
          text-decoration: none;
        }

        .brand-block {
          min-width: 0;
        }

        .brand-subtitle {
          max-width: 440px;
          margin: 6px 0 0;
          color: rgba(246, 255, 247, 0.54);
          line-height: 1.6;
          font-size: 14px;
        }

        .topnav,
        .artist-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .topnav {
          justify-content: flex-end;
        }

        .nav-chip,
        .nav-button,
        .hero-primary,
        .hero-secondary,
        .hero-admin,
        .featured-link,
        .track-link,
        .empty-reset-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 46px;
          padding: 0 16px;
          border-radius: 12px;
          text-decoration: none;
        }

        .nav-chip,
        .hero-secondary,
        .empty-reset-link {
          border: 1px solid rgba(28, 28, 28, 0.1);
          border-color: rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.06);
          color: rgba(246, 255, 247, 0.82);
        }

        .nav-chip-primary,
        .nav-chip-admin,
        .nav-button,
        .hero-primary,
        .hero-admin,
        .featured-link,
        .track-link {
          border: none;
          color: #06100b;
          line-height: 1.9;
        }

        .nav-chip-primary,
        .nav-button,
        .hero-primary,
        .featured-link,
        .track-link {
          background: #b7ff4a;
          box-shadow: 0 16px 34px rgba(183, 255, 74, 0.18);
        }

        .nav-chip-admin,
        .hero-admin {
          color: #f8fff8;
          background: rgba(82, 227, 255, 0.16);
          box-shadow: 0 16px 30px rgba(11, 95, 106, 0.18);
        }

        .artist-link {
          color: inherit;
          text-decoration: none;
          transition: color 180ms ease, transform 180ms ease;
        }

        .artist-link:hover {
          color: #7d3d2c;
        }

        .nav-button {
          cursor: pointer;
        }

        .nav-muted {
          color: #6d655d;
        }

        .role-chip {
          display: inline-flex;
          align-items: center;
          min-height: 42px;
          padding: 0 16px;
          border-radius: 12px;
          background: rgba(183, 255, 74, 0.14);
          color: #d9ff9a;
          font-weight: 600;
        }

        .hero-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.05fr) minmax(390px, 0.95fr);
          gap: clamp(22px, 3vw, 34px);
          max-width: var(--container-wide);
          margin: 18px auto 0;
          padding: clamp(22px, 3vw, 34px);
          border: 1px solid var(--border-soft);
          border-radius: var(--radius-2xl);
          background:
            radial-gradient(circle at 16% 18%, rgba(101, 220, 233, 0.14), transparent 34%),
            radial-gradient(circle at 78% 10%, rgba(184, 244, 106, 0.095), transparent 26%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.055), rgba(255, 255, 255, 0.02)),
            linear-gradient(135deg, #07090b 0%, #0c1215 56%, #111614 100%);
          box-shadow: 0 44px 120px rgba(5, 6, 8, 0.32);
        }

        .status-banner,
        .track-card,
        .rail-card {
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          box-shadow: 0 22px 60px rgba(0, 0, 0, 0.22);
          backdrop-filter: blur(18px);
        }

        .hero-copy {
          display: grid;
          gap: 20px;
          align-content: start;
        }

        .hero-copy-content {
          padding: clamp(12px, 2vw, 20px) 8px 4px;
          border: none;
          border-radius: 0;
          background: transparent;
          box-shadow: none;
          backdrop-filter: none;
        }

        .hero-kicker,
        .section-label,
        .rail-tag {
          margin: 0 0 10px;
          color: #b7ff4a;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.18em;
          text-transform: uppercase;
        }

        .hero-title {
          margin: 0;
          max-width: 920px;
          color: #f6fff7;
          font-size: clamp(44px, 6.2vw, 86px);
          line-height: 0.98;
          letter-spacing: 0;
        }

        .hero-title span,
        .hero-title em {
          display: block;
        }

        .hero-title em {
          font-style: italic;
          color: rgba(246, 255, 247, 0.92);
        }

        .hero-text {
          margin: 22px 0 0;
          max-width: 720px;
          color: rgba(246, 255, 247, 0.68);
          font-size: clamp(16px, 1.6vw, 19px);
          line-height: 1.82;
        }

        .hero-actions {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
          margin-top: 26px;
          align-items: stretch;
        }

        .hero-proof {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 20px;
        }

        .hero-proof span {
          display: inline-flex;
          align-items: center;
          min-height: 34px;
          padding: 0 12px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 999px;
          color: rgba(246, 255, 247, 0.58);
          background: rgba(255, 255, 255, 0.045);
          font-size: 12px;
          font-weight: 750;
        }

        .stats-row {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 10px;
          margin-top: 0;
        }

        .stat-card {
          padding: 16px;
          border-radius: var(--radius-lg);
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.075), rgba(255, 255, 255, 0.032)),
            rgba(255, 255, 255, 0.045);
          border: 1px solid var(--border-soft);
          backdrop-filter: blur(18px);
        }

        .stat-value {
          display: block;
          color: #f6fff7;
          font-size: clamp(26px, 4vw, 38px);
          font-weight: 850;
          line-height: 1;
        }

        .stat-label {
          display: block;
          margin-top: 8px;
          color: rgba(246, 255, 247, 0.5);
          font-size: 14px;
        }

        .hero-rail {
          display: grid;
          gap: 14px;
        }

        .rail-card {
          padding: 20px;
          border-radius: var(--radius-lg);
          border-color: var(--border-soft);
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.075), rgba(255, 255, 255, 0.032)),
            rgba(255, 255, 255, 0.05);
          color: #f6fff7;
          box-shadow: var(--shadow-soft);
        }

        .algorithm-card {
          overflow: hidden;
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.08), rgba(255, 255, 255, 0.04)),
            radial-gradient(circle at 88% 18%, rgba(82, 227, 255, 0.18), transparent 30%);
          border-color: rgba(255, 255, 255, 0.1);
        }

        .rail-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
        }

        .rail-dot {
          width: 10px;
          height: 10px;
          border-radius: 999px;
          background: #20adb5;
          box-shadow: 0 0 0 8px rgba(32, 173, 181, 0.1);
        }

        .rail-dot-soft {
          background: #20adb5;
          box-shadow: 0 0 0 8px rgba(32, 173, 181, 0.12);
        }

        .rail-title {
          margin: 18px 0 0;
          color: #f6fff7;
          font-size: 23px;
          line-height: 1.16;
          letter-spacing: -0.03em;
        }

        .rail-copy {
          margin: 10px 0 0;
          color: rgba(248, 255, 248, 0.7);
          line-height: 1.75;
        }

        .formula-board {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 16px;
          padding: 16px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.06);
          color: #fff8f1;
          box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.08);
        }

        .formula-symbol,
        .formula-equals,
        .formula-term,
        .formula-plus {
          font-family: var(--font-mono);
          line-height: 1;
        }

        .formula-symbol {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 38px;
          height: 38px;
          border-radius: 999px;
          background: rgba(183, 255, 74, 0.16);
          color: #b7ff4a;
          font-size: 22px;
          font-weight: 800;
        }

        .formula-equals,
        .formula-plus {
          color: rgba(255, 248, 241, 0.52);
        }

        .formula-term {
          padding: 8px 10px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.08);
          color: #fff8f1;
          font-size: 13px;
          font-weight: 700;
        }

        .algorithm-legend,
        .filter-chip-list {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 16px;
        }

        .algorithm-legend span,
        .filter-chip-list span {
          display: inline-flex;
          align-items: center;
          min-height: 34px;
          padding: 0 12px;
          border-radius: 999px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.08);
          color: rgba(248, 255, 248, 0.74);
          font-size: 13px;
          font-weight: 600;
        }

        .filter-card-active {
          background:
            linear-gradient(135deg, rgba(250, 252, 248, 0.14), rgba(235, 244, 242, 0.08)),
            radial-gradient(circle at 88% 18%, rgba(82, 227, 255, 0.18), transparent 28%);
          color: #f6fff7;
          border-color: rgba(255, 255, 255, 0.12);
        }

        .filter-card-active .rail-copy {
          color: rgba(246, 255, 247, 0.7);
        }

        .filter-card-active .filter-chip-list span {
          background: rgba(255, 255, 255, 0.08);
          color: rgba(246, 255, 247, 0.74);
        }

        .filter-reset-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 42px;
          margin-top: 16px;
          padding: 0 16px;
          border-radius: 12px;
          color: #fff8f1;
          background: #06100b;
          text-decoration: none;
        }

        .featured-card {
          background: rgba(255, 255, 255, 0.06);
        }

        .featured-spotlight {
          display: grid;
          gap: 16px;
          margin-top: 16px;
        }

        .featured-cover {
          overflow: hidden;
          border-radius: 14px;
          aspect-ratio: 1 / 1;
          background: #06090b;
        }

        .featured-cover-image {
          width: 100%;
          height: 100%;
          object-fit: cover;
          object-position: center;
        }

        .featured-body {
          display: grid;
          gap: 12px;
        }

        .featured-tags,
        .track-meta {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
        }

        .featured-body h2,
        .track-title {
          margin: 0;
          color: #f6fff7;
          font-size: 28px;
          line-height: 1.04;
        }

        .featured-body h2 {
          color: #f6fff7;
        }

        .track-title {
          font-size: 24px;
        }

        .featured-body p,
        .track-description,
        .track-artist,
        .track-time,
        .section-note,
        .status-copy {
          margin: 0;
          color: rgba(246, 255, 247, 0.66);
          line-height: 1.75;
        }

        .featured-body p {
          color: rgba(246, 255, 247, 0.66);
        }

        .preview-player {
          display: grid;
          grid-template-columns: 42px 1fr auto;
          align-items: center;
          gap: 12px;
          min-height: 54px;
          padding: 8px 12px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.055);
        }

        .preview-play {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 38px;
          height: 38px;
          border-radius: 999px;
          color: #06100b;
          background: linear-gradient(135deg, var(--accent-strong), var(--accent));
          font-size: 13px;
          box-shadow: var(--shadow-accent);
        }

        .preview-wave {
          display: flex;
          align-items: center;
          gap: 4px;
          min-width: 0;
        }

        .preview-wave i {
          display: block;
          width: 100%;
          max-width: 34px;
          height: 18px;
          border-radius: 999px;
          background: rgba(101, 220, 233, 0.24);
        }

        .preview-wave i:nth-child(2),
        .preview-wave i:nth-child(4) {
          height: 28px;
          background: rgba(184, 244, 106, 0.24);
        }

        .preview-wave i:nth-child(3) {
          height: 36px;
          background: rgba(246, 255, 247, 0.2);
        }

        .preview-meta {
          color: rgba(246, 255, 247, 0.52);
          font-size: 12px;
          font-weight: 760;
          white-space: nowrap;
        }

        .mini-list {
          display: grid;
          gap: 10px;
          margin-top: 18px;
        }

        .mini-item {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding: 14px 16px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.06);
          color: #f6fff7;
          cursor: pointer;
        }

        .mini-item-active {
          border-color: rgba(183, 255, 74, 0.34);
          background: rgba(82, 227, 255, 0.1);
        }

        .status-banner {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 18px;
          max-width: var(--container-wide);
          margin: 24px auto 0;
          padding: 24px 28px;
          border-radius: var(--radius-lg);
          color: #f6fff7;
        }

        .section-title {
          margin: 0;
          color: #f6fff7;
          font-size: clamp(28px, 4vw, 40px);
          letter-spacing: -0.04em;
        }

        .product-section {
          position: relative;
          z-index: 1;
          max-width: var(--container-wide);
          margin: 24px auto 0;
          padding: 28px;
          border: 1px solid var(--border-soft);
          border-radius: var(--radius-xl);
          background:
            radial-gradient(circle at 88% 0%, rgba(184, 244, 106, 0.08), transparent 26%),
            rgba(255, 255, 255, 0.04);
          backdrop-filter: blur(18px);
        }

        .product-section-head {
          align-items: start;
        }

        .product-section .section-title {
          max-width: 760px;
        }

        .value-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
          margin-top: 22px;
        }

        .value-card {
          display: grid;
          gap: 14px;
          padding: 22px;
          min-height: 220px;
        }

        .value-index {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 44px;
          height: 30px;
          border-radius: 999px;
          color: var(--accent-strong);
          background: rgba(184, 244, 106, 0.1);
          font-size: 12px;
          font-weight: 850;
          font-family: var(--font-mono);
        }

        .value-card h3 {
          margin: 0;
          color: var(--text-main);
          font-size: 24px;
          line-height: 1.12;
        }

        .value-card p {
          margin: 0;
          color: var(--text-muted);
          line-height: 1.75;
        }

        .tracks-section {
          max-width: var(--container-wide);
          margin: 34px auto 0;
          padding: 28px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: var(--radius-xl);
          background:
            radial-gradient(circle at 12% 0%, rgba(82, 227, 255, 0.08), transparent 28%),
            rgba(255, 255, 255, 0.045);
          box-shadow: 0 28px 80px rgba(0, 0, 0, 0.24);
          backdrop-filter: blur(18px);
        }

        .section-head {
          display: flex;
          justify-content: space-between;
          align-items: end;
          gap: 16px;
          flex-wrap: wrap;
        }

        .empty-state {
          display: flex;
          align-items: center;
          gap: 14px;
          flex-wrap: wrap;
          margin-top: 18px;
        }

        .tracks-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
          gap: 14px;
          margin-top: 18px;
        }

        .track-card {
          display: grid;
          grid-template-rows: auto 1fr;
          gap: 14px;
          padding: 10px;
          border-radius: var(--radius-lg);
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.07), rgba(255, 255, 255, 0.03)),
            rgba(255, 255, 255, 0.045);
          transition: transform 220ms ease, box-shadow 220ms ease, border-color 220ms ease;
        }

        .track-card:hover {
          border-color: rgba(82, 227, 255, 0.28);
          box-shadow: 0 28px 70px rgba(0, 0, 0, 0.32);
        }

        .cover-shell {
          overflow: hidden;
          border-radius: 12px;
          aspect-ratio: 1 / 1;
          background: #06090b;
        }

        .cover-image {
          width: 100%;
          height: 100%;
          object-fit: cover;
          object-position: center;
        }

        .track-body {
          display: grid;
          gap: 12px;
          padding: 0 4px 4px;
        }

        .track-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .final-cta {
          position: relative;
          z-index: 1;
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          align-items: center;
          gap: 24px;
          max-width: var(--container-wide);
          margin: 24px auto 0;
          padding: clamp(24px, 4vw, 40px);
          border-radius: var(--radius-xl);
          overflow: hidden;
        }

        .final-cta::before {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background:
            radial-gradient(circle at 12% 10%, rgba(101, 220, 233, 0.11), transparent 26%),
            radial-gradient(circle at 90% 40%, rgba(184, 244, 106, 0.09), transparent 24%);
        }

        .final-cta > * {
          position: relative;
          z-index: 1;
        }

        .final-cta h2 {
          margin: 0;
          color: var(--text-main);
          font-size: clamp(28px, 4vw, 46px);
          line-height: 1.05;
          letter-spacing: 0;
        }

        .final-cta p:not(.section-label) {
          max-width: 720px;
          margin: 14px 0 0;
          color: var(--text-muted);
          line-height: 1.75;
        }

        .final-actions {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          gap: 12px;
          flex-wrap: wrap;
        }

        .nav-chip:hover,
        .nav-button:hover,
        .hero-primary:hover,
        .hero-secondary:hover,
        .hero-admin:hover,
        .featured-link:hover,
        .track-link:hover,
        .empty-reset-link:hover,
        .mini-item:hover {
          transform: translateY(-2px);
        }

        @keyframes drift {
          0%,
          100% {
            transform: translate3d(0, 0, 0);
          }
          50% {
            transform: translate3d(16px, -18px, 0);
          }
        }

        @media (max-width: 1024px) {
          .topbar {
            align-items: flex-start;
          }

          .topnav {
            justify-content: flex-start;
          }

          .hero-grid {
            grid-template-columns: 1fr;
          }

          .value-grid,
          .final-cta {
            grid-template-columns: 1fr;
          }

          .status-banner {
            flex-direction: column;
            align-items: flex-start;
          }

          .stats-row {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        @media (max-width: 720px) {
          .home-shell {
            padding: 16px 14px 48px;
          }

          .topbar {
            flex-direction: column;
            align-items: stretch;
            gap: 16px;
          }

          .brand-block,
          .topnav,
          .artist-actions {
            width: 100%;
          }

          .brand-subtitle {
            max-width: none;
          }

          .stats-row {
            grid-template-columns: 1fr;
          }

          .topnav,
          .artist-actions {
            display: grid;
            grid-template-columns: 1fr;
          }

          .nav-chip,
          .nav-button,
          .role-chip,
          .nav-muted,
          .hero-primary,
          .hero-secondary,
          .hero-admin,
          .featured-link,
          .track-link,
          .empty-reset-link {
            width: 100%;
          }

          .role-chip,
          .nav-muted {
            justify-content: center;
            text-align: center;
          }

          .hero-title {
            max-width: none;
            font-size: clamp(30px, 9.4vw, 44px);
            line-height: 1.08;
          }

          .hero-text {
            font-size: 15px;
            line-height: 1.7;
          }

          .hero-actions {
            display: grid;
            grid-template-columns: 1fr;
          }

          .hero-proof {
            display: grid;
            grid-template-columns: 1fr;
          }

          .rail-head,
          .track-footer {
            align-items: stretch;
            flex-direction: column;
          }

          .product-section,
          .tracks-section,
          .final-cta {
            padding: 20px;
            border-radius: 22px;
          }

          .value-card {
            min-height: auto;
          }

          .preview-player {
            grid-template-columns: 42px 1fr;
          }

          .preview-meta {
            grid-column: 1 / -1;
          }

          .mini-item {
            flex-direction: column;
            align-items: flex-start;
          }

          .hero-copy,
          .rail-card,
          .status-banner,
          .track-card {
            border-radius: 22px;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          [data-reveal] {
            opacity: 1;
            transform: none;
            transition: none;
          }
        }
      `}</style>
    </>
  );
}
