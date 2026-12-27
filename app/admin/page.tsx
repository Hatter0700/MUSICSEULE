import { loginHref } from "@/utils/navigation";
import { coverSrc } from "@/utils/media";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminTrackManager } from "@/components/admin-track-manager";
import { CoverPlaceholder } from "@/components/cover-placeholder";
import { StatusTag } from "@/components/status-tag";
import { categories } from "@/utils/feedback";
import { resolveFeedback } from "./actions";
import { createServiceRoleSupabaseClient, isAdmin } from "@/utils/supabase/admin";
import { createServerSupabaseClient } from "@/utils/supabase/server";
import type { TrackRatingRecord, TrackRecord } from "@/utils/supabase/config";

export const dynamic = "force-dynamic";

type TrackSummary = Pick<
  TrackRecord,
  | "id"
  | "title"
  | "artist_name"
  | "description"
  | "cover_url"
  | "status"
  | "created_at"
  | "created_by"
  | "audio_url"
  | "audio_version"
  | "rights_confirmed"
  | "rights_confirmed_at"
  | "audio_file_size"
  | "cover_file_size"
  | "audio_mime_type"
  | "cover_mime_type"
>;

type RatingSummary = Pick<TrackRatingRecord, "track_id" | "score" | "updated_at" | "user_id">;

type RatedTrack = {
  id: number;
  title: string;
  artist_name: string;
  cover_url: string | null;
  averageScore: number;
  ratingCount: number;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatScore(value: number | null) {
  if (value === null) {
    return "暂无评分";
  }

  return `${value.toFixed(1)} / 10`;
}

function getUserTotal(data: { users?: unknown[]; total?: number } | null | undefined) {
  return typeof data?.total === "number" ? data.total : data?.users?.length ?? 0;
}

function pickTopRatedTrack(tracks: TrackSummary[], ratings: RatingSummary[]) {
  if (ratings.length === 0) {
    return null;
  }

  const ratingMap = new Map<number, RatingSummary[]>();

  ratings.forEach((rating) => {
    const current = ratingMap.get(rating.track_id) ?? [];
    current.push(rating);
    ratingMap.set(rating.track_id, current);
  });

  const candidates: RatedTrack[] = tracks
    .map((track) => {
      const trackRatings = ratingMap.get(track.id) ?? [];

      if (trackRatings.length === 0) {
        return null;
      }

      const averageScore =
        trackRatings.reduce((sum, rating) => sum + Number(rating.score), 0) / trackRatings.length;

      return {
        id: track.id,
        title: track.title,
        artist_name: track.artist_name,
        cover_url: track.cover_url,
        averageScore,
        ratingCount: trackRatings.length,
      };
    })
    .filter((track): track is RatedTrack => track !== null);

  return (
    candidates.sort((left, right) => {
      if (right.averageScore !== left.averageScore) {
        return right.averageScore - left.averageScore;
      }

      return right.ratingCount - left.ratingCount;
    })[0] ?? null
  );
}

export default async function AdminPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(loginHref("/admin"));
  }

  if (!isAdmin(user)) {
    return (
      <main className="admin-shell">
        <div className="admin-ambient admin-ambient-left" />
        <div className="admin-ambient admin-ambient-right" />

        <section className="admin-blocked">
          <p className="admin-kicker">MUSICSEULE ADMIN</p>
          <h1>当前账号没有后台访问权限</h1>
          <p>
            仅已确认邮箱且获授权的管理员账号可以访问后台。
          </p>
          <div className="admin-blocked-actions">
            <Link href="/" className="admin-primary-link">
              返回首页
            </Link>
            <Link href={loginHref("/admin")} className="admin-secondary-link">
              重新登录
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const serviceRoleClient = createServiceRoleSupabaseClient();
  const hasServiceRole = Boolean(serviceRoleClient);
  const feedback = await serviceRoleClient?.from("beta_feedback")
    .select("id,created_at,category,message,contact", { count: "exact" })
    .is("resolved_at", null).order("created_at").limit(20);

  let totalUsers = 0;
  let totalTracks = 0;
  let publishedTracks = 0;
  let draftTracks = 0;
  let totalRatings = 0;
  let averageRating: number | null = null;
  let recentTracks: TrackSummary[] = [];
  let recentRatings: (RatingSummary & { title: string; artist_name: string })[] = [];
  let allTracks: TrackSummary[] = [];
  let topRatedTrack: RatedTrack | null = null;

  if (serviceRoleClient) {
    const [usersResult, tracksResult, ratingsResult] = await Promise.all([
      serviceRoleClient.auth.admin.listUsers({ page: 1, perPage: 1 }),
      serviceRoleClient
        .from("tracks")
        .select("id, title, artist_name, description, cover_url, audio_url, audio_version, status, created_at, created_by, rights_confirmed, rights_confirmed_at, audio_file_size, cover_file_size, audio_mime_type, cover_mime_type")
        .order("created_at", { ascending: false }),
      supabase
        .from("track_ratings")
        .select("track_id, score, updated_at, user_id")
        .order("updated_at", { ascending: false }),
    ]);

    const tracks = (tracksResult.data ?? []) as TrackSummary[];
    const ratings = (ratingsResult.data ?? []) as RatingSummary[];

    allTracks = tracks;
    totalUsers = getUserTotal(usersResult.data);
    totalTracks = tracks.length;
    publishedTracks = tracks.filter((track) => track.status === "published").length;
    draftTracks = tracks.filter((track) => track.status === "draft").length;
    totalRatings = ratings.length;
    averageRating =
      ratings.length === 0
        ? null
        : ratings.reduce((sum, rating) => sum + Number(rating.score), 0) / ratings.length;
    recentTracks = tracks.slice(0, 5);
    topRatedTrack = pickTopRatedTrack(tracks, ratings);

    const trackMap = new Map(tracks.map((track) => [track.id, track]));
    recentRatings = ratings.slice(0, 5).map((rating) => {
      const track = trackMap.get(rating.track_id);

      return {
        ...rating,
        title: track?.title ?? "未知作品",
        artist_name: track?.artist_name ?? "未知音乐人",
      };
    });
  } else {
    const [tracksResult, ratingsResult] = await Promise.all([
      supabase
        .from("tracks")
        .select("id, title, artist_name, description, cover_url, audio_url, audio_version, status, created_at, created_by, rights_confirmed, rights_confirmed_at, audio_file_size, cover_file_size, audio_mime_type, cover_mime_type")
        .eq("status", "published")
        .order("created_at", { ascending: false }),
      supabase
        .from("track_ratings")
        .select("track_id, score, updated_at, user_id")
        .order("updated_at", { ascending: false }),
    ]);

    const tracks = (tracksResult.data ?? []) as TrackSummary[];
    const ratings = (ratingsResult.data ?? []) as RatingSummary[];

    allTracks = tracks;
    totalUsers = new Set([
      ...tracks.map((track) => track.created_by),
      ...ratings.map((rating) => rating.user_id),
    ]).size;
    totalTracks = tracks.length;
    publishedTracks = tracks.length;
    draftTracks = 0;
    totalRatings = ratings.length;
    averageRating =
      ratings.length === 0
        ? null
        : ratings.reduce((sum, rating) => sum + Number(rating.score), 0) / ratings.length;
    recentTracks = tracks.slice(0, 5);
    topRatedTrack = pickTopRatedTrack(tracks, ratings);

    const trackMap = new Map(tracks.map((track) => [track.id, track]));
    recentRatings = ratings.slice(0, 5).map((rating) => {
      const track = trackMap.get(rating.track_id);

      return {
        ...rating,
        title: track?.title ?? "公开作品",
        artist_name: track?.artist_name ?? "未知音乐人",
      };
    });
  }

  const ratedWorkCount = new Set(recentRatings.map((rating) => rating.track_id)).size;
  const publishRate = totalTracks === 0 ? 0 : Math.round((publishedTracks / totalTracks) * 100);
  const ratingDensity = totalTracks === 0 ? 0 : (totalRatings / totalTracks).toFixed(1);

  return (
    <main className="admin-shell">
      <div className="admin-ambient admin-ambient-left" />
      <div className="admin-ambient admin-ambient-right" />

      <div className="admin-stack">
        <section className="admin-hero">
          <div className="admin-hero-copy">
            <p className="admin-kicker">MUSICSEULE ADMIN</p>
            <h1 className="admin-title">平台后台总览</h1>

            <div className="admin-actions">
              <Link href="/" className="admin-primary-link">
                返回首页
              </Link>
              <Link href="/my-tracks" className="admin-secondary-link">
                我的作品
              </Link>
            </div>
          </div>

          <div className="admin-spotlight">
            <div className="admin-spotlight-head">
              <StatusTag tone={hasServiceRole ? "published" : "muted"}>
                {hasServiceRole ? "真实全站模式" : "公开数据模式"}
              </StatusTag>
              <span className="admin-spotlight-note">管理员白名单已启用</span>
            </div>

            {topRatedTrack ? (
              <div className="admin-featured-card">
                <div className="admin-featured-cover">
                  {topRatedTrack.cover_url ? (
                    <Image unoptimized
                      src={coverSrc(topRatedTrack)!}
                      alt={`${topRatedTrack.title} cover`}
                      width={240}
                      height={240}
                      className="admin-featured-image"
                    />
                  ) : (
                    <CoverPlaceholder label="TOP PICK" />
                  )}
                </div>
                <div className="admin-featured-body">
                  <p className="admin-featured-kicker">当前高分作品</p>
                  <h2>{topRatedTrack.title}</h2>
                  <p>{topRatedTrack.artist_name}</p>
                  <div className="admin-featured-tags">
                    <StatusTag tone="rating">{formatScore(topRatedTrack.averageScore)}</StatusTag>
                    <StatusTag tone="muted">{topRatedTrack.ratingCount} 人评分</StatusTag>
                  </div>
                </div>
              </div>
            ) : (
              <div className="admin-empty-card">
                <p>暂无评分数据</p>
              </div>
            )}
          </div>
        </section>

        <details className="admin-feedback">
          <summary>内测反馈与投诉 · {feedback?.count ?? "—"} 条待处理</summary>
          {!feedback || feedback.error ? <p>暂时无法读取反馈，请检查服务端配置及数据库迁移。</p> :
            !feedback.count ? <p>暂无待处理反馈。</p> : <p>优先显示最早收到的 20 条。处理完毕后，后续反馈会自动补上。</p>}
          {feedback?.data?.map(row => (
            <article key={row.id}>
              <strong>{categories[row.category as keyof typeof categories]}</strong>
              <time>{new Date(row.created_at).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" })} 北京时间</time>
              <p>{row.message}</p>
              {row.contact && <p>联系邮箱　{row.contact}</p>}
              <form action={resolveFeedback}>
                <input type="hidden" name="id" value={row.id} />
                <button type="submit" className="btn btn-secondary">标为已处理</button>
              </form>
            </article>
          ))}
        </details>

        <section className="metric-grid">
          <article className="metric-card metric-card-strong">
            <span className="metric-label">{hasServiceRole ? "用户总数" : "活跃用户估算"}</span>
            <strong className="metric-value">{totalUsers}</strong>
          </article>

          <article className="metric-card">
            <span className="metric-label">作品总数</span>
            <strong className="metric-value">{totalTracks}</strong>
          </article>

          <article className="metric-card">
            <span className="metric-label">已发布作品</span>
            <strong className="metric-value">{publishedTracks}</strong>
            <span className="metric-note">发布率 {publishRate}%</span>
          </article>

          <article className="metric-card">
            <span className="metric-label">评分总数</span>
            <strong className="metric-value">{totalRatings}</strong>
            <span className="metric-note">平均每首 {ratingDensity}</span>
          </article>

          <article className="metric-card">
            <span className="metric-label">平均评分</span>
            <strong className="metric-value metric-value-small">{formatScore(averageRating)}</strong>
          </article>
        </section>

        <AdminTrackManager tracks={allTracks} managementEnabled={hasServiceRole} />

        <section className="admin-lower-grid">
          <article className="panel-card">
            <div className="panel-head">
              <div>
                <p className="panel-kicker">LATEST TRACKS</p>
                <h2>最近上传</h2>
              </div>
              <StatusTag tone="muted">{recentTracks.length} 条</StatusTag>
            </div>

            {recentTracks.length === 0 ? (
              <p className="panel-empty">暂无上传记录</p>
            ) : (
              <div className="list-stack">
                {recentTracks.map((track) => (
                  <article key={track.id} className="list-card">
                    <div className="list-cover">
                      {track.cover_url ? (
                        <Image unoptimized
                          src={coverSrc(track)!}
                          alt={`${track.title} cover`}
                          width={180}
                          height={180}
                          className="list-cover-image"
                        />
                      ) : (
                        <CoverPlaceholder compact label="TRACK" />
                      )}
                    </div>

                    <div className="list-body">
                      <div className="list-meta">
                        <h3>{track.title}</h3>
                        <p>{track.artist_name}</p>
                      </div>
                      <div className="list-footer">
                        <StatusTag tone={track.status === "published" ? "published" : "draft"}>
                          {track.status === "published" ? "已发布" : track.status === "blocked" ? "平台封禁" : "草稿"}
                        </StatusTag>
                        <span>{formatDate(track.created_at)}</span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </article>

          <article className="panel-card">
            <div className="panel-head">
              <div>
                <p className="panel-kicker">LATEST RATINGS</p>
                <h2>最近评分</h2>
              </div>
              <StatusTag tone="rating">{recentRatings.length} 条</StatusTag>
            </div>

            {recentRatings.length === 0 ? (
              <p className="panel-empty">暂无评分记录</p>
            ) : (
              <div className="list-stack">
                {recentRatings.map((rating) => (
                  <article
                    key={`${rating.track_id}-${rating.user_id}-${rating.updated_at}`}
                    className="rating-card"
                  >
                    <div className="rating-head">
                      <div>
                        <h3>{rating.title}</h3>
                        <p>{rating.artist_name}</p>
                      </div>
                      <StatusTag tone="rating">{formatScore(Number(rating.score))}</StatusTag>
                    </div>
                    <div className="rating-footer">
                      <span>用户 {rating.user_id.slice(0, 8)}...</span>
                      <span>{formatDate(rating.updated_at)}</span>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </article>

          <article className="panel-card panel-card-tall">
            <div className="panel-head">
              <div>
                <p className="panel-kicker">HEALTH CHECK</p>
                <h2>平台状态</h2>
              </div>
            </div>

            <div className="health-stack">
              <div className="health-row">
                <div>
                  <span className="health-label">发布内容占比</span>
                  <strong className="health-value">{publishRate}%</strong>
                </div>
                <div className="health-track">
                  <span className="health-fill" style={{ width: `${publishRate}%` }} />
                </div>
              </div>

              <div className="health-row">
                <div>
                  <span className="health-label">草稿储备</span>
                  <strong className="health-value">{draftTracks}</strong>
                </div>
                <div className="health-track">
                  <span
                    className="health-fill health-fill-muted"
                    style={{
                      width: `${totalTracks === 0 ? 0 : Math.max((draftTracks / totalTracks) * 100, 8)}%`,
                    }}
                  />
                </div>
              </div>

              <div className="health-row">
                <div>
                  <span className="health-label">最近评分涉及作品</span>
                  <strong className="health-value">{ratedWorkCount}</strong>
                </div>
                <div className="health-track">
                  <span
                    className="health-fill health-fill-teal"
                    style={{
                      width: `${totalTracks === 0 ? 0 : Math.max((ratedWorkCount / totalTracks) * 100, 8)}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </article>
        </section>
      </div>
    </main>
  );
}
