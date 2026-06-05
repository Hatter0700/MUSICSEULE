"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useCallback, useEffect, useRef, useState } from "react";
import {
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlaylistAddIcon,
  PlusIcon,
  RepeatIcon,
  ShuffleIcon,
} from "@/components/player-icons";
import { StatusTag } from "@/components/status-tag";
import { TrackArtwork } from "@/components/track-artwork";
import { TrackPlayer } from "@/components/track-player";
import { getSafeUser, getViewerRole } from "@/utils/supabase/auth";
import { createClient } from "@/utils/supabase/client";
import {
  TRACK_ASSETS_BUCKET,
  type PlaylistRecord,
  type PlaylistTrackWithTrack,
  type TrackCommentRecord,
  type TrackListenRecord,
  type TrackPlayStatsRecord,
  type TrackRatingRecord,
  type TrackRecord,
  type TrackStatus,
} from "@/utils/supabase/config";
import { extractTrackAssetPath } from "@/utils/track-assets";

type ViewerRole = "guest" | "listener" | "artist";
type PlayMode = "sequence" | "repeat-one" | "shuffle";
type PlaylistTrackItem = PlaylistTrackWithTrack & { tracks: TrackRecord };
type RelatedTrack = TrackRecord & {
  ratingAverage: number | null;
  ratingCount: number;
  playCount: number;
};
type SupabaseLikeError = {
  code?: string;
  message?: string;
};
const COMMENT_MAX_LENGTH = 500;

function isDuplicatePlaylistTrackError(error: SupabaseLikeError | null) {
  return error?.code === "23505" || error?.message?.toLowerCase().includes("duplicate");
}

function normalizeScoreInput(value: string) {
  if (!value) {
    return "";
  }

  const sanitized = value.replace(/[^\d.]/g, "");
  const [integerPart = "", decimalPart = ""] = sanitized.split(".");
  const limitedInteger = integerPart.slice(0, 2);
  const limitedDecimal = decimalPart.slice(0, 1);

  return limitedDecimal ? `${limitedInteger}.${limitedDecimal}` : limitedInteger;
}

function parseScoreValue(value: string) {
  if (!value) {
    return null;
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10) {
    return null;
  }

  return Number(parsed.toFixed(1));
}

export default function TrackDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const trackId = Number(id);
  const playlistAudioRef = useRef<HTMLAudioElement | null>(null);
  const [supabase] = useState(() => createClient());
  const [track, setTrack] = useState<TrackRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [viewerRole, setViewerRole] = useState<ViewerRole>("guest");
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [ownRating, setOwnRating] = useState<TrackRatingRecord | null>(null);
  const [hasCompletedListen, setHasCompletedListen] = useState(false);
  const [ratingCount, setRatingCount] = useState(0);
  const [averageScore, setAverageScore] = useState<number | null>(null);
  const [playCount, setPlayCount] = useState(0);
  const [uniqueListenerCount, setUniqueListenerCount] = useState(0);
  const [scoreInput, setScoreInput] = useState("9.5");
  const [showRatingPanel, setShowRatingPanel] = useState(false);
  const [isSavingRating, setIsSavingRating] = useState(false);
  const [ratingMessage, setRatingMessage] = useState("");
  const [comments, setComments] = useState<TrackCommentRecord[]>([]);
  const [commentInput, setCommentInput] = useState("");
  const [commentMessage, setCommentMessage] = useState("");
  const [isPostingComment, setIsPostingComment] = useState(false);
  const [relatedTracks, setRelatedTracks] = useState<RelatedTrack[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(null);
  const [playlistItems, setPlaylistItems] = useState<PlaylistTrackItem[]>([]);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [playlistMessage, setPlaylistMessage] = useState("");
  const [playlistIndex, setPlaylistIndex] = useState(0);
  const [playlistMode, setPlaylistMode] = useState<PlayMode>("sequence");
  const [isPlaylistPlaying, setIsPlaylistPlaying] = useState(false);
  const [isPlaylistActing, setIsPlaylistActing] = useState(false);
  const [ownerMessage, setOwnerMessage] = useState("");
  const [isOwnerActing, setIsOwnerActing] = useState(false);

  const selectedPlaylist = playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null;
  const currentPlaylistItem = playlistItems[playlistIndex] ?? null;
  const isTrackOwner = Boolean(track && viewerId && track.created_by === viewerId);

  const applyRatingSummary = (ratings: TrackRatingRecord[], currentUserId: string | null) => {
    setRatingCount(ratings.length);

    if (ratings.length === 0) {
      setAverageScore(null);
    } else {
      const totalScore = ratings.reduce((sum, rating) => sum + Number(rating.score), 0);
      setAverageScore(totalScore / ratings.length);
    }

    const myRating = currentUserId
      ? ratings.find((rating) => rating.user_id === currentUserId) ?? null
      : null;

    setOwnRating(myRating);

    if (myRating) {
      setScoreInput(Number(myRating.score).toFixed(1));
      setShowRatingPanel(true);
    }
  };

  const refreshRatings = useCallback(
    async (currentUserId: string | null) => {
      const { data, error } = await supabase
        .from("track_ratings")
        .select("id, track_id, user_id, score, created_at, updated_at")
        .eq("track_id", trackId);

      if (error) {
        setRatingMessage(`评分读取失败：${error.message}`);
        return;
      }

      applyRatingSummary((data ?? []) as TrackRatingRecord[], currentUserId);
    },
    [supabase, trackId]
  );

  const refreshListenStatus = useCallback(
    async (currentUserId: string | null) => {
      if (!currentUserId) {
        setHasCompletedListen(false);
        return;
      }

      const { data, error } = await supabase
        .from("track_listens")
        .select("id, track_id, user_id, completed_at")
        .eq("track_id", trackId)
        .eq("user_id", currentUserId)
        .maybeSingle();

      if (error) {
        setRatingMessage(`播放记录读取失败：${error.message}`);
        return;
      }

      setHasCompletedListen(Boolean(data as TrackListenRecord | null));
    },
    [supabase, trackId]
  );

  const refreshPlayStats = useCallback(async () => {
    const { data, error } = await supabase
      .from("track_play_stats")
      .select("track_id, play_count, unique_listener_count")
      .eq("track_id", trackId)
      .maybeSingle();

    if (error) {
      setRatingMessage(`播放统计读取失败：${error.message}`);
      return;
    }

    const stats = data as TrackPlayStatsRecord | null;
    setPlayCount(Number(stats?.play_count ?? 0));
    setUniqueListenerCount(Number(stats?.unique_listener_count ?? 0));
  }, [supabase, trackId]);

  const refreshComments = useCallback(async () => {
    const { data, error } = await supabase
      .from("track_comments")
      .select(
        "id, track_id, user_id, content, status, moderation_status, moderation_reason, created_at, updated_at"
      )
      .eq("track_id", trackId)
      .eq("status", "visible")
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      setCommentMessage(`评论读取失败：${error.message}`);
      return;
    }

    setComments((data ?? []) as TrackCommentRecord[]);
  }, [supabase, trackId]);

  const loadRelatedArtistTracks = useCallback(
    async (artistId: string) => {
      const { data, error } = await supabase
        .from("tracks")
        .select("id, title, artist_name, description, cover_url, audio_url, status, created_at, created_by")
        .eq("created_by", artistId)
        .eq("status", "published")
        .neq("id", trackId)
        .order("created_at", { ascending: false })
        .limit(6);

      if (error) {
        setRelatedTracks([]);
        return;
      }

      const nextTracks = (data ?? []) as TrackRecord[];
      const trackIds = nextTracks.map((item) => item.id);

      if (trackIds.length === 0) {
        setRelatedTracks([]);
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

      const ratingMap = new Map<number, TrackRatingRecord[]>();
      ((ratingsResult.data ?? []) as TrackRatingRecord[]).forEach((rating) => {
        const current = ratingMap.get(rating.track_id) ?? [];
        current.push(rating);
        ratingMap.set(rating.track_id, current);
      });

      const playStatsMap = new Map<number, TrackPlayStatsRecord>();
      ((playStatsResult.data ?? []) as TrackPlayStatsRecord[]).forEach((stats) => {
        playStatsMap.set(stats.track_id, stats);
      });

      setRelatedTracks(
        nextTracks.map((item) => {
          const ratings = ratingMap.get(item.id) ?? [];
          const average =
            ratings.length === 0
              ? null
              : ratings.reduce((sum, rating) => sum + Number(rating.score), 0) / ratings.length;

          return {
            ...item,
            ratingAverage: average,
            ratingCount: ratings.length,
            playCount: Number(playStatsMap.get(item.id)?.play_count ?? 0),
          };
        })
      );
    },
    [supabase, trackId]
  );

  const loadPlaylistItems = useCallback(
    async (playlistId: number) => {
      const { data, error } = await supabase
        .from("playlist_tracks")
        .select(
          "id, playlist_id, track_id, position, added_at, tracks(id, title, artist_name, description, cover_url, audio_url, status, created_at, created_by)"
        )
        .eq("playlist_id", playlistId)
        .order("position", { ascending: true })
        .order("added_at", { ascending: true });

      if (error) {
        setPlaylistMessage(`歌单读取失败：${error.message}`);
        return;
      }

      const items = ((data ?? []) as unknown as PlaylistTrackWithTrack[]).filter(
        (item): item is PlaylistTrackItem => Boolean(item.tracks)
      );

      setPlaylistItems(items);
      setPlaylistIndex(0);
      setIsPlaylistPlaying(false);
    },
    [supabase]
  );

  const loadPlaylists = useCallback(
    async (preferredPlaylistId?: number | null) => {
      const { data, error } = await supabase
        .from("playlists")
        .select("id, user_id, name, created_at, updated_at")
        .order("created_at", { ascending: false });

      if (error) {
        setPlaylistMessage(`歌单列表读取失败：${error.message}`);
        return;
      }

      const nextPlaylists = (data ?? []) as PlaylistRecord[];
      const nextSelected = preferredPlaylistId ?? nextPlaylists[0]?.id ?? null;

      setPlaylists(nextPlaylists);
      setSelectedPlaylistId(nextSelected);

      if (nextSelected) {
        await loadPlaylistItems(nextSelected);
      } else {
        setPlaylistItems([]);
      }
    },
    [loadPlaylistItems, supabase]
  );

  const cleanupTrackAssets = async (currentTrack: TrackRecord) => {
    const assetPaths = [
      extractTrackAssetPath(currentTrack.audio_url),
      extractTrackAssetPath(currentTrack.cover_url),
    ].filter((path): path is string => Boolean(path));

    if (assetPaths.length === 0) {
      return null;
    }

    const { error } = await supabase.storage
      .from(TRACK_ASSETS_BUCKET)
      .remove([...new Set(assetPaths)]);

    return error;
  };

  const handleOwnerStatusChange = async (nextStatus: TrackStatus) => {
    if (!track || !isTrackOwner) {
      return;
    }

    setIsOwnerActing(true);
    setOwnerMessage("");

    const { error } = await supabase.from("tracks").update({ status: nextStatus }).eq("id", track.id);

    setIsOwnerActing(false);

    if (error) {
      setOwnerMessage(`状态更新失败：${error.message}`);
      return;
    }

    setTrack({ ...track, status: nextStatus });
    setOwnerMessage(nextStatus === "published" ? "作品已重新发布。" : "作品已下架，当前只对你自己可见。");
    router.refresh();
  };

  const handleOwnerDelete = async () => {
    if (!track || !isTrackOwner) {
      return;
    }

    if (!window.confirm(`确定删除《${track.title}》吗？删除后无法恢复。`)) {
      return;
    }

    const deletingTrack = track;
    setIsOwnerActing(true);
    setOwnerMessage("");

    const { error } = await supabase.from("tracks").delete().eq("id", deletingTrack.id);

    if (error) {
      setIsOwnerActing(false);
      setOwnerMessage(`删除作品失败：${error.message}`);
      return;
    }

    await cleanupTrackAssets(deletingTrack);
    setIsOwnerActing(false);
    router.replace("/my-tracks");
    router.refresh();
  };

  useEffect(() => {
    const loadTrackDetail = async () => {
      const { user, error: userError } = await getSafeUser(supabase);

      if (userError) {
        setMessage("暂时无法确认登录状态，请检查网络或稍后重试。");
        setLoading(false);
        return;
      }

      const role: ViewerRole = user ? (await getViewerRole(supabase, user)).role : "guest";

      setViewerRole(role);
      setViewerId(user?.id ?? null);

      const trackResponse = await supabase
        .from("tracks")
        .select(
          "id, title, artist_name, description, cover_url, audio_url, status, created_at, created_by"
        )
        .eq("id", trackId)
        .single();

      if (trackResponse.error) {
        setMessage("这首歌暂时不可用，可能已下架、仍在草稿中，或你没有访问权限。");
        setLoading(false);
        return;
      }

      setTrack(trackResponse.data as TrackRecord);
      const currentTrack = trackResponse.data as TrackRecord;

      await Promise.all([
        refreshRatings(user?.id ?? null),
        refreshListenStatus(user?.id ?? null),
        refreshPlayStats(),
        refreshComments(),
        loadRelatedArtistTracks(currentTrack.created_by),
        user ? loadPlaylists() : Promise.resolve(),
      ]);

      setLoading(false);
    };

    void loadTrackDetail();
  }, [
    loadPlaylists,
    loadRelatedArtistTracks,
    refreshComments,
    refreshListenStatus,
    refreshPlayStats,
    refreshRatings,
    supabase,
    trackId,
  ]);

  useEffect(() => {
    const audio = playlistAudioRef.current;

    if (!audio || !currentPlaylistItem) {
      return;
    }

    audio.load();

    if (isPlaylistPlaying) {
      void audio.play().catch(() => setIsPlaylistPlaying(false));
    }
  }, [currentPlaylistItem, isPlaylistPlaying]);

  const handleAudioEnded = async () => {
    const completedAt = new Date().toISOString();
    const { error: playEventError } = await supabase.from("track_play_events").insert({
      track_id: trackId,
      user_id: viewerId,
      completed_at: completedAt,
    });

    if (playEventError) {
      setRatingMessage(`播放次数记录失败：${playEventError.message}`);
    } else {
      await refreshPlayStats();
    }

    if (viewerRole !== "listener" || !viewerId) {
      return;
    }

    const { error } = await supabase.from("track_listens").upsert(
      {
        track_id: trackId,
        user_id: viewerId,
        completed_at: completedAt,
      },
      {
        onConflict: "track_id,user_id",
      }
    );

    if (error) {
      setRatingMessage(`记录播放完成失败：${error.message}`);
      return;
    }

    setHasCompletedListen(true);
    setShowRatingPanel(true);
    setRatingMessage(
      ownRating
        ? "你已经获得评分资格，现在可以继续修改评分。"
        : "你已经完整听完这首歌，现在可以为它评分。"
    );
  };

  const handleSaveRating = async () => {
    if (viewerRole !== "listener" || !viewerId || !hasCompletedListen) {
      return;
    }

    const parsedScore = parseScoreValue(scoreInput);

    if (parsedScore === null) {
      setRatingMessage("请输入 0.1 到 10 之间的分数，并保留 1 位小数。");
      return;
    }

    setIsSavingRating(true);
    setRatingMessage("");

    const payload = {
      track_id: trackId,
      user_id: viewerId,
      score: parsedScore,
      updated_at: new Date().toISOString(),
    };

    const { error } = await supabase.from("track_ratings").upsert(payload, {
      onConflict: "track_id,user_id",
    });

    setIsSavingRating(false);

    if (error) {
      setRatingMessage(`保存评分失败：${error.message}`);
      return;
    }

    setScoreInput(parsedScore.toFixed(1));
    setShowRatingPanel(true);
    setRatingMessage(ownRating ? "你的评分已更新。" : "评分成功，感谢你的反馈。");
    await refreshRatings(viewerId);
  };

  const handleSubmitComment = async () => {
    const content = commentInput.trim();

    if (!viewerId) {
      setCommentMessage("请先登录账号再发表评论。");
      return;
    }

    if (!content) {
      setCommentMessage("评论内容不能为空。");
      return;
    }

    if (content.length > COMMENT_MAX_LENGTH) {
      setCommentMessage(`评论最多 ${COMMENT_MAX_LENGTH} 个字符。`);
      return;
    }

    setIsPostingComment(true);
    setCommentMessage("");

    const { data, error } = await supabase
      .from("track_comments")
      .insert({
        track_id: trackId,
        user_id: viewerId,
        content,
        status: "visible",
        moderation_status: "not_required",
      })
      .select(
        "id, track_id, user_id, content, status, moderation_status, moderation_reason, created_at, updated_at"
      )
      .single();

    setIsPostingComment(false);

    if (error) {
      setCommentMessage(`评论发布失败：${error.message}`);
      return;
    }

    setComments((current) => [data as TrackCommentRecord, ...current]);
    setCommentInput("");
    setCommentMessage("评论已发布。");
  };

  const createPlaylistAndAddTrack = async () => {
    if (!viewerId || !newPlaylistName.trim()) {
      setPlaylistMessage("请先输入新歌单名称。");
      return;
    }

    setIsPlaylistActing(true);
    const { data, error } = await supabase
      .from("playlists")
      .insert({
        user_id: viewerId,
        name: newPlaylistName.trim(),
      })
      .select("id, user_id, name, created_at, updated_at")
      .single();

    if (error) {
      setIsPlaylistActing(false);
      setPlaylistMessage(`创建歌单失败：${error.message}`);
      return;
    }

    const playlist = data as PlaylistRecord;
    const { error: addError } = await supabase.from("playlist_tracks").insert({
      playlist_id: playlist.id,
      track_id: trackId,
      position: 0,
    });

    setIsPlaylistActing(false);

    if (addError) {
      if (isDuplicatePlaylistTrackError(addError)) {
        setPlaylistMessage("歌单已创建，但当前歌曲已经在这个歌单里了。");
        await loadPlaylists(playlist.id);
        return;
      }

      setPlaylistMessage(`歌单已创建，但添加歌曲失败：${addError.message}`);
      await loadPlaylists(playlist.id);
      return;
    }

    setNewPlaylistName("");
    setPlaylistMessage("已创建歌单并加入当前歌曲。");
    await loadPlaylists(playlist.id);
  };

  const addCurrentTrackToPlaylist = async () => {
    if (!selectedPlaylistId) {
      setPlaylistMessage("请先选择一个歌单。");
      return;
    }

    if (playlistItems.some((item) => item.track_id === trackId)) {
      setPlaylistMessage("这首歌已经在当前歌单里了。");
      return;
    }

    setIsPlaylistActing(true);
    const { error } = await supabase.from("playlist_tracks").insert({
      playlist_id: selectedPlaylistId,
      track_id: trackId,
      position: playlistItems.length,
    });
    setIsPlaylistActing(false);

    if (error) {
      if (isDuplicatePlaylistTrackError(error)) {
        setPlaylistMessage("这首歌已经在当前歌单里了。");
        return;
      }

      setPlaylistMessage(`加入歌单失败：${error.message}`);
      return;
    }

    setPlaylistMessage("当前歌曲已加入歌单。");
    await loadPlaylistItems(selectedPlaylistId);
  };

  const playPlaylistAt = (index: number) => {
    if (!playlistItems[index]) {
      return;
    }

    setPlaylistIndex(index);
    setIsPlaylistPlaying(true);
  };

  const playPlaylistNext = () => {
    if (playlistItems.length === 0) {
      return;
    }

    if (playlistMode === "shuffle" && playlistItems.length > 1) {
      let nextIndex = Math.floor(Math.random() * playlistItems.length);
      if (nextIndex === playlistIndex) {
        nextIndex = (nextIndex + 1) % playlistItems.length;
      }
      playPlaylistAt(nextIndex);
      return;
    }

    playPlaylistAt((playlistIndex + 1) % playlistItems.length);
  };

  const togglePlaylistPlayback = () => {
    const audio = playlistAudioRef.current;

    if (!audio || !currentPlaylistItem) {
      return;
    }

    if (isPlaylistPlaying) {
      audio.pause();
      setIsPlaylistPlaying(false);
      return;
    }

    void audio.play().then(() => setIsPlaylistPlaying(true));
  };

  const handlePlaylistEnded = async () => {
    if (!currentPlaylistItem) {
      return;
    }

    const completedAt = new Date().toISOString();
    await supabase.from("track_play_events").insert({
      track_id: currentPlaylistItem.track_id,
      user_id: viewerId,
      completed_at: completedAt,
    });

    if (viewerRole === "listener" && viewerId) {
      await supabase.from("track_listens").upsert(
        {
          track_id: currentPlaylistItem.track_id,
          user_id: viewerId,
          completed_at: completedAt,
        },
        { onConflict: "track_id,user_id" }
      );
    }

    if (playlistMode === "repeat-one") {
      const audio = playlistAudioRef.current;
      if (audio) {
        audio.currentTime = 0;
        await audio.play();
      }
      return;
    }

    playPlaylistNext();
  };

  const renderRatingAction = () => {
    if (viewerRole === "artist") {
      return <p className="rating-note">音乐人账号不能参与评分，但可以查看这首歌的平均分。</p>;
    }

    if (viewerRole === "guest") {
      return <p className="rating-note">登录普通用户账号后，完整播放一遍就能获得这首歌的评分资格。</p>;
    }

    if (!hasCompletedListen) {
      return (
        <p className="rating-note">
          普通用户需要先把这首歌完整播放一遍。听完后，这个账号就可以一直评分和修改评分。
        </p>
      );
    }

    return (
      <>
        <div className="rating-toolbar">
          <p className="rating-note">
            {ownRating ? "你已经评过分了，现在可以继续修改。" : "你已经完整听过一遍，现在可以给这首歌打分。"}
          </p>
          <button
            type="button"
            className="action-button"
            onClick={() => setShowRatingPanel((current) => !current)}
          >
            {ownRating ? "修改我的评分" : "立即评分"}
          </button>
        </div>

        {showRatingPanel && (
          <div className="rating-panel">
            <div className="panel-copy">
              <h3>{ownRating ? "修改我的评分" : "为这首歌评分"}</h3>
              <p>请输入 0.1 到 10 的分数，并保留 1 位小数，例如 9.5。</p>
            </div>

            <label className="score-label" htmlFor="track-score-input">
              输入评分
            </label>
            <input
              id="track-score-input"
              type="text"
              inputMode="decimal"
              value={scoreInput}
              onChange={(event) => setScoreInput(normalizeScoreInput(event.target.value))}
              placeholder="例如 9.5"
              className="score-input"
            />

            <button
              type="button"
              className="save-button"
              onClick={handleSaveRating}
              disabled={isSavingRating}
            >
              {isSavingRating ? "保存中..." : ownRating ? "更新评分" : "提交评分"}
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <>
      <main className="page-shell">
        <div className="ambient ambient-left" />
        <div className="ambient ambient-right" />
        <div className="grid-lines" aria-hidden="true" />

        <div className="page-stack">
          <Link href="/" className="back-link">
            返回首页
          </Link>

          {loading ? (
            <section className="status-panel state-panel track-detail-loading">
              <p className="status-eyebrow">TRACK DETAIL</p>
              <h1>正在加载歌曲详情...</h1>
              <p>稍等一下，作品信息、封面和评分数据正在同步进来。</p>
              <div className="detail-skeleton-grid" aria-label="正在加载歌曲详情">
                <div className="detail-skeleton-cover skeleton" />
                <div className="detail-skeleton-copy">
                  <div className="detail-skeleton-line skeleton" />
                  <div className="detail-skeleton-line detail-skeleton-line-short skeleton" />
                  <div className="detail-skeleton-line detail-skeleton-line-mid skeleton" />
                </div>
              </div>
            </section>
          ) : !track ? (
            <section className="status-panel state-panel feedback feedback-error">
              <p className="status-eyebrow">TRACK DETAIL</p>
              <h1>这首歌暂时不可用</h1>
              <p>{message}</p>
            </section>
          ) : (
            <>
              <section className="hero-grid">
                <div className="cover-panel">
                  <div className="cover-shell">
                    <TrackArtwork
                      src={track.cover_url}
                      alt={`${track.title} cover`}
                      className="cover-image"
                      width={1080}
                      height={1080}
                      sizes="(max-width: 1024px) 100vw, 44vw"
                      priority
                    />
                    <div className="cover-glow" />
                  </div>
                </div>

                <div className="hero-copy">
                  <p className="eyebrow">TRACK DETAIL</p>
                  <h1 className="page-title">{track.title}</h1>
                  <p className="artist-line">
                    作者：
                    <Link href={`/artists/${track.created_by}`}>{track.artist_name}</Link>
                  </p>
                  <p className="hero-description">
                    {track.description || "这首歌还没有简介，但它已经准备好被更多人听见。"}
                  </p>

                  <div className="meta-row">
                    <StatusTag tone="muted">歌曲 ID #{track.id}</StatusTag>
                    <Link href={`/artists/${track.created_by}`} className="meta-link tag-link-reset">
                      <StatusTag tone="muted">音乐人 ID {track.created_by}</StatusTag>
                    </Link>
                    <StatusTag tone="muted">
                      发布时间 {new Date(track.created_at).toLocaleString()}
                    </StatusTag>
                  </div>

                  <div className="hero-stats">
                    <div className="stat-card">
                      <span className="stat-label">平均分</span>
                      <strong className="stat-value">
                        {averageScore === null ? "--" : averageScore.toFixed(1)} / 10
                      </strong>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">评分人数</span>
                      <strong className="stat-value">{ratingCount}</strong>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">播放次数</span>
                      <strong className="stat-value">{playCount}</strong>
                    </div>
                    <div className="stat-card">
                      <span className="stat-label">我的评分</span>
                      <strong className="stat-value">
                        {viewerRole === "listener" && ownRating
                          ? `${Number(ownRating.score).toFixed(1)} / 10`
                          : "--"}
                      </strong>
                    </div>
                  </div>
                </div>
              </section>

              <section className="content-grid">
                <div className="content-column">
                  <section className="surface-card player-card">
                    <div className="section-head">
                      <div>
                        <p className="section-eyebrow">PLAYBACK</p>
                        <h2>开始播放</h2>
                      </div>
                      <StatusTag tone="muted">audio</StatusTag>
                    </div>

                    <p className="section-copy">
                      普通用户第一次完整播放后，会获得这首歌的评分资格。之后回到这里就能直接修改评分。
                    </p>

                    <TrackPlayer
                      key={track.id}
                      artistName={track.artist_name}
                      audioUrl={track.audio_url}
                      coverUrl={track.cover_url}
                      onEnded={handleAudioEnded}
                      title={track.title}
                    />
                  </section>

                  <section className="surface-card">
                    <div className="section-head">
                      <div>
                        <p className="section-eyebrow">DESCRIPTION</p>
                        <h2>歌曲简介</h2>
                      </div>
                    </div>
                    <p className="section-copy section-copy-wide">
                      {track.description || "这首歌还没有简介。"}
                    </p>
                  </section>

                  {relatedTracks.length > 0 && (
                    <section className="surface-card related-card">
                      <div className="section-head">
                        <div>
                          <p className="section-eyebrow">MORE FROM ARTIST</p>
                          <h2>同一音乐人的其他作品</h2>
                        </div>
                        <Link href={`/artists/${track.created_by}`} className="artist-profile-link">
                          查看主页
                        </Link>
                      </div>

                      <div className="related-grid">
                        {relatedTracks.map((relatedTrack) => (
                          <Link
                            key={relatedTrack.id}
                            href={`/tracks/${relatedTrack.id}`}
                            className="related-track"
                          >
                            <div className="related-cover">
                              <TrackArtwork
                                src={relatedTrack.cover_url}
                                alt={`${relatedTrack.title} cover`}
                                className="related-cover-image"
                                compact
                                label="TRACK"
                                width={320}
                                height={320}
                                sizes="(max-width: 720px) 50vw, 220px"
                              />
                            </div>
                            <div className="related-body">
                              <strong>{relatedTrack.title}</strong>
                              <span>{relatedTrack.artist_name}</span>
                              <small>
                                {relatedTrack.ratingAverage === null
                                  ? "暂无评分"
                                  : `${relatedTrack.ratingAverage.toFixed(1)} / 10`}
                                {" · "}
                                {relatedTrack.playCount} 次播放
                              </small>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </section>
                  )}

                  <section className="surface-card comments-card">
                    <div className="section-head">
                      <div>
                        <p className="section-eyebrow">COMMENTS</p>
                        <h2>听众评论</h2>
                      </div>
                      <StatusTag tone="muted">{comments.length} 条</StatusTag>
                    </div>

                    {viewerId ? (
                      <div className="comment-form">
                        <label className="comment-label" htmlFor="track-comment-input">
                          写下你的听后感
                        </label>
                        <textarea
                          id="track-comment-input"
                          value={commentInput}
                          onChange={(event) => setCommentInput(event.target.value)}
                          maxLength={COMMENT_MAX_LENGTH}
                          placeholder="分享你听完这首歌后的感受"
                          className="comment-input"
                        />
                        <div className="comment-actions">
                          <span className="comment-count">
                            {commentInput.trim().length}/{COMMENT_MAX_LENGTH}
                          </span>
                          <button
                            type="button"
                            className="save-button"
                            onClick={handleSubmitComment}
                            disabled={isPostingComment}
                          >
                            {isPostingComment ? "发布中..." : "发布评论"}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="comment-note">
                        登录后可以发表评论。现在可以先浏览其他听众留下的内容。
                      </p>
                    )}

                    {commentMessage && <p className="comment-feedback">{commentMessage}</p>}

                    {comments.length === 0 ? (
                      <div className="comments-empty">
                        <p>还没有评论，第一条听后感正在等一个认真听完的人。</p>
                      </div>
                    ) : (
                      <div className="comment-list">
                        {comments.map((comment) => (
                          <article key={comment.id} className="comment-item">
                            <div className="comment-meta">
                              <strong>用户 {comment.user_id.slice(0, 8)}...</strong>
                              <span>{new Date(comment.created_at).toLocaleString()}</span>
                            </div>
                            <p>{comment.content}</p>
                          </article>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                <aside className="side-column">
                  {isTrackOwner && (
                    <section className="surface-card owner-card">
                      <div className="section-head">
                        <div>
                          <p className="section-eyebrow">OWNER TOOLS</p>
                          <h2>作品管理</h2>
                        </div>
                        <StatusTag tone={track.status === "published" ? "published" : "draft"}>
                          {track.status === "published" ? "已发布" : "草稿/下架"}
                        </StatusTag>
                      </div>

                      <p className="section-copy">
                        这是你自己的作品。你可以回到作品库编辑文件和文字，也可以在这里快速调整发布状态。
                      </p>

                      <div className="owner-actions">
                        <Link href="/my-tracks" className="secondary-link">
                          编辑作品
                        </Link>
                        <button
                          type="button"
                          className="owner-action-button"
                          onClick={() =>
                            handleOwnerStatusChange(track.status === "published" ? "draft" : "published")
                          }
                          disabled={isOwnerActing}
                        >
                          {isOwnerActing
                            ? "处理中..."
                            : track.status === "published"
                              ? "下架作品"
                              : "重新发布"}
                        </button>
                        <button
                          type="button"
                          className="owner-danger-button"
                          onClick={handleOwnerDelete}
                          disabled={isOwnerActing}
                        >
                          删除作品
                        </button>
                      </div>

                      {ownerMessage && <p className="owner-feedback">{ownerMessage}</p>}
                    </section>
                  )}

                  <section className="surface-card playlist-card">
                    <div className="section-head">
                      <div>
                        <p className="section-eyebrow">PLAYLIST</p>
                        <h2>加入歌单</h2>
                      </div>
                      <PlaylistAddIcon size={24} />
                    </div>

                    {viewerId ? (
                      <>
                        <div className="playlist-actions">
                          <select
                            value={selectedPlaylistId ?? ""}
                            onChange={async (event) => {
                              const playlistId = Number(event.target.value);
                              setSelectedPlaylistId(Number.isFinite(playlistId) ? playlistId : null);
                              if (playlistId) {
                                await loadPlaylistItems(playlistId);
                              }
                            }}
                            className="playlist-select"
                          >
                            <option value="">选择歌单</option>
                            {playlists.map((playlist) => (
                              <option key={playlist.id} value={playlist.id}>
                                {playlist.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className="playlist-action-button"
                            onClick={addCurrentTrackToPlaylist}
                            disabled={isPlaylistActing || !selectedPlaylistId}
                          >
                            <PlusIcon size={18} />
                            加入
                          </button>
                        </div>

                        <div className="playlist-create-row">
                          <input
                            value={newPlaylistName}
                            onChange={(event) => setNewPlaylistName(event.target.value)}
                            placeholder="新建歌单并加入"
                            className="playlist-input"
                          />
                          <button
                            type="button"
                            className="playlist-action-button"
                            onClick={createPlaylistAndAddTrack}
                            disabled={isPlaylistActing}
                          >
                            创建
                          </button>
                        </div>

                        {playlistMessage && <p className="playlist-feedback">{playlistMessage}</p>}

                        <div className="mini-playlist-player">
                          <div>
                            <p className="playlist-now-label">当前歌单</p>
                            <h3>{selectedPlaylist?.name ?? "未选择歌单"}</h3>
                            <p>{currentPlaylistItem?.tracks.title ?? "选择歌单后可在这里连续播放"}</p>
                          </div>

                          <audio ref={playlistAudioRef} onEnded={handlePlaylistEnded}>
                            {currentPlaylistItem && (
                              <source src={currentPlaylistItem.tracks.audio_url} type="audio/mpeg" />
                            )}
                          </audio>

                          <div className="playlist-controls">
                            <button type="button" onClick={togglePlaylistPlayback} disabled={!currentPlaylistItem}>
                              {isPlaylistPlaying ? <PauseIcon size={22} /> : <PlayIcon size={22} />}
                            </button>
                            <button type="button" onClick={playPlaylistNext} disabled={playlistItems.length === 0}>
                              <NextIcon size={22} />
                            </button>
                            <button
                              type="button"
                              className={playlistMode === "repeat-one" ? "playlist-mode-active" : ""}
                              onClick={() =>
                                setPlaylistMode(playlistMode === "repeat-one" ? "sequence" : "repeat-one")
                              }
                            >
                              <RepeatIcon size={22} />
                            </button>
                            <button
                              type="button"
                              className={playlistMode === "shuffle" ? "playlist-mode-active" : ""}
                              onClick={() => setPlaylistMode(playlistMode === "shuffle" ? "sequence" : "shuffle")}
                            >
                              <ShuffleIcon size={22} />
                            </button>
                          </div>

                          <div className="mini-queue">
                            {playlistItems.length === 0 ? (
                              <p>这个歌单还没有歌曲。</p>
                            ) : (
                              playlistItems.slice(0, 6).map((item, index) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  className={index === playlistIndex ? "mini-queue-active" : ""}
                                  onClick={() => playPlaylistAt(index)}
                                >
                                  <span>{item.tracks.title}</span>
                                  <small>{item.tracks.artist_name}</small>
                                </button>
                              ))
                            )}
                          </div>

                          <Link href="/playlists" className="secondary-link playlist-full-link">
                            管理全部歌单
                          </Link>
                        </div>
                      </>
                    ) : (
                      <p className="playlist-feedback">登录后可以创建歌单并收藏当前歌曲。</p>
                    )}
                  </section>

                  <section className="surface-card rating-card">
                    <div className="section-head">
                      <div>
                        <p className="section-eyebrow">RATING</p>
                        <h2>听后评分</h2>
                      </div>
                      <StatusTag tone="rating">10 分制</StatusTag>
                    </div>

                    <div className="mini-stats">
                      <div className="mini-card">
                        <span>平均分</span>
                        <strong>{averageScore === null ? "--" : averageScore.toFixed(1)}</strong>
                      </div>
                      <div className="mini-card">
                        <span>总人数</span>
                        <strong>{ratingCount}</strong>
                      </div>
                      <div className="mini-card">
                        <span>播放次数</span>
                        <strong>{playCount}</strong>
                      </div>
                      <div className="mini-card">
                        <span>独立听众</span>
                        <strong>{uniqueListenerCount}</strong>
                      </div>
                    </div>

                    {renderRatingAction()}

                    {ratingMessage && <p className="rating-feedback">{ratingMessage}</p>}
                  </section>

                  <section className="surface-card">
                    <div className="section-head">
                      <div>
                        <p className="section-eyebrow">PUBLISHER</p>
                        <h2>作品信息</h2>
                      </div>
                    </div>

                    <div className="info-list">
                      <div className="info-row">
                        <span>状态</span>
                        <strong>
                          <StatusTag tone={track.status === "published" ? "published" : "draft"}>
                            {track.status === "published" ? "已发布" : "草稿/下架"}
                          </StatusTag>
                        </strong>
                      </div>
                      <div className="info-row">
                        <span>音乐人 ID</span>
                        <strong>
                          <Link href={`/artists/${track.created_by}`} className="info-link">
                            {track.created_by}
                          </Link>
                        </strong>
                      </div>
                      <div className="info-row">
                        <span>作品编号</span>
                        <strong>#{track.id}</strong>
                      </div>
                    </div>

                    <Link href="/" className="secondary-link">
                      回到作品列表
                    </Link>
                  </section>
                </aside>
              </section>
            </>
          )}
        </div>
      </main>

      <style jsx>{`
        .page-shell {
          position: relative;
          overflow: hidden;
          min-height: 100vh;
          max-width: 1280px;
          margin: 0 auto;
          padding: 20px 20px 56px;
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

        .ambient {
          position: absolute;
          border-radius: 999px;
          filter: blur(90px);
          opacity: 0.42;
          pointer-events: none;
          animation: drift 14s ease-in-out infinite;
        }

        .ambient-left {
          top: 48px;
          left: -90px;
          width: 280px;
          height: 280px;
          background: rgba(242, 108, 79, 0.28);
        }

        .ambient-right {
          right: -110px;
          bottom: 50px;
          width: 340px;
          height: 340px;
          background: rgba(32, 173, 181, 0.18);
          animation-delay: -5s;
        }

        .page-stack {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 22px;
        }

        .back-link {
          display: inline-flex;
          align-items: center;
          width: fit-content;
          min-height: 42px;
          padding: 0 16px;
          border-radius: 999px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 251, 247, 0.72);
          color: #5f3428;
          text-decoration: none;
          backdrop-filter: blur(12px);
          transition: transform 180ms ease, border-color 180ms ease;
        }

        .back-link:hover {
          transform: translateY(-1px);
          border-color: rgba(242, 108, 79, 0.28);
        }

        .status-panel,
        .surface-card,
        .hero-grid {
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 251, 247, 0.84);
          box-shadow: 0 24px 60px rgba(31, 22, 18, 0.08);
          backdrop-filter: blur(18px);
        }

        .status-panel {
          padding: 36px;
          border-radius: 32px;
        }

        .status-eyebrow,
        .eyebrow,
        .section-eyebrow {
          margin: 0 0 12px;
          color: #a24e37;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        .status-panel h1,
        .page-title,
        .section-head h2 {
          margin: 0;
          color: #181511;
          letter-spacing: -0.05em;
        }

        .status-panel h1 {
          font-size: clamp(34px, 5vw, 52px);
        }

        .status-panel p:last-child {
          margin: 16px 0 0;
          color: #5e5851;
          line-height: 1.8;
        }

        .detail-skeleton-grid {
          display: grid;
          grid-template-columns: minmax(180px, 280px) minmax(0, 1fr);
          gap: 18px;
          margin-top: 24px;
          align-items: center;
        }

        .detail-skeleton-cover {
          aspect-ratio: 1 / 1;
        }

        .detail-skeleton-copy {
          display: grid;
          gap: 12px;
        }

        .detail-skeleton-line {
          height: 18px;
        }

        .detail-skeleton-line-short {
          width: 46%;
        }

        .detail-skeleton-line-mid {
          width: 72%;
        }

        .hero-grid {
          display: grid;
          grid-template-columns: minmax(320px, 0.92fr) minmax(0, 1.08fr);
          gap: 28px;
          padding: 28px;
          border-radius: 36px;
        }

        .cover-panel {
          display: flex;
        }

        .cover-shell {
          position: relative;
          width: 100%;
          overflow: hidden;
          border-radius: 30px;
          aspect-ratio: 1 / 1;
          min-height: 0;
          background:
            linear-gradient(160deg, rgba(255, 255, 255, 0.48), rgba(255, 255, 255, 0.12)),
            linear-gradient(180deg, #191311 0%, #3f2c22 100%);
        }

        .cover-image {
          width: 100%;
          height: 100%;
          object-fit: cover;
          object-position: center;
          display: block;
        }

        .cover-glow {
          position: absolute;
          inset: auto -12% -20% auto;
          width: 210px;
          height: 210px;
          border-radius: 999px;
          background: rgba(242, 108, 79, 0.24);
          filter: blur(50px);
          pointer-events: none;
        }

        .hero-copy {
          display: flex;
          flex-direction: column;
          justify-content: center;
        }

        .page-title {
          font-size: clamp(42px, 6vw, 72px);
          line-height: 0.94;
        }

        .artist-line {
          margin: 16px 0 0;
          color: #433d37;
          font-size: 20px;
        }

        .artist-line :global(a),
        .meta-link,
        .info-link {
          color: inherit;
          text-decoration: none;
        }

        .artist-line :global(a):hover,
        .info-link:hover {
          color: #7d3d2c;
        }

        .meta-link {
          display: inline-flex;
          max-width: 100%;
        }

        .hero-description {
          max-width: 700px;
          margin: 20px 0 0;
          color: #5e5851;
          font-size: 17px;
          line-height: 1.9;
        }

        .meta-row {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 22px;
        }

        .meta-row :global(span) {
          max-width: 100%;
          word-break: break-word;
        }

        .hero-stats {
          display: grid;
          grid-template-columns: repeat(4, minmax(0, 1fr));
          gap: 14px;
          margin-top: 26px;
        }

        .stat-card,
        .mini-card {
          padding: 18px;
          border-radius: 24px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.72);
        }

        .stat-label,
        .mini-card span {
          display: block;
          color: #7d3d2c;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }

        .stat-value,
        .mini-card strong {
          display: block;
          margin-top: 12px;
          color: #181511;
          font-size: clamp(24px, 3vw, 34px);
          line-height: 1;
        }

        .content-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.15fr) minmax(320px, 0.85fr);
          gap: 22px;
          align-items: start;
        }

        .content-column,
        .side-column {
          display: flex;
          flex-direction: column;
          gap: 22px;
        }

        .surface-card {
          padding: 24px;
          border-radius: 30px;
          transition: transform 220ms ease, box-shadow 220ms ease;
        }

        .surface-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 30px 60px rgba(31, 22, 18, 0.1);
        }

        .section-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 14px;
        }

        .section-head h2 {
          font-size: 30px;
        }

        .section-copy,
        .rating-note,
        .rating-feedback,
        .panel-copy p {
          margin: 0;
          color: #5e5851;
          line-height: 1.85;
        }

        .section-copy {
          margin-top: 14px;
        }

        .section-copy-wide {
          font-size: 16px;
        }

        .artist-profile-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 40px;
          padding: 0 14px;
          border-radius: 999px;
          border: 1px solid rgba(125, 61, 44, 0.16);
          color: #7d3d2c;
          background: rgba(255, 255, 255, 0.62);
          text-decoration: none;
          white-space: nowrap;
        }

        .related-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 12px;
          margin-top: 18px;
        }

        .related-track {
          overflow: hidden;
          border-radius: 20px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.72);
          color: inherit;
          text-decoration: none;
          transition: transform 180ms ease, box-shadow 180ms ease;
        }

        .related-track:hover {
          transform: translateY(-2px);
          box-shadow: 0 18px 32px rgba(31, 22, 18, 0.08);
        }

        .related-cover {
          overflow: hidden;
          aspect-ratio: 1 / 1;
          background:
            linear-gradient(160deg, rgba(255, 255, 255, 0.4), rgba(255, 255, 255, 0.12)),
            linear-gradient(180deg, #1a1311 0%, #3d2c22 100%);
        }

        .related-cover-image {
          display: block;
          width: 100%;
          aspect-ratio: 1 / 1;
          object-fit: cover;
          object-position: center;
        }

        .related-body {
          display: grid;
          gap: 5px;
          padding: 12px;
        }

        .related-body strong {
          color: #181511;
          line-height: 1.25;
        }

        .related-body span,
        .related-body small {
          color: #6e665f;
          line-height: 1.5;
        }

        .mini-stats {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          margin-top: 18px;
        }

        @media (max-width: 1180px) {
          .hero-stats {
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
        }

        .rating-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
          margin-top: 18px;
        }

        .action-button,
        .save-button,
        .secondary-link,
        .owner-action-button,
        .owner-danger-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: fit-content;
          min-height: 48px;
          padding: 0 18px;
          border: none;
          border-radius: 999px;
          text-decoration: none;
          color: #fff7ef;
          background: linear-gradient(135deg, #17110e 0%, #3c2920 100%);
          box-shadow: 0 14px 28px rgba(23, 17, 14, 0.16);
          cursor: pointer;
          transition: transform 180ms ease, box-shadow 180ms ease;
        }

        .action-button:hover,
        .save-button:hover,
        .secondary-link:hover,
        .owner-action-button:hover,
        .owner-danger-button:hover {
          transform: translateY(-1px);
        }

        .owner-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 18px;
        }

        .owner-action-button:disabled,
        .owner-danger-button:disabled {
          cursor: wait;
          opacity: 0.65;
        }

        .owner-danger-button {
          color: #a33427;
          background: rgba(255, 239, 234, 0.92);
          border: 1px solid rgba(176, 61, 47, 0.16);
          box-shadow: none;
        }

        .owner-feedback {
          margin: 14px 0 0;
          color: #1f6a55;
          line-height: 1.7;
        }

        .rating-panel {
          margin-top: 18px;
          padding: 20px;
          border-radius: 24px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.76);
        }

        .panel-copy h3 {
          margin: 0;
          color: #181511;
          font-size: 24px;
          letter-spacing: -0.03em;
        }

        .panel-copy p {
          margin-top: 10px;
        }

        .score-label {
          display: block;
          margin-top: 18px;
          color: #433d37;
          font-size: 14px;
          font-weight: 600;
        }

        .score-input {
          width: 100%;
          min-height: 50px;
          margin-top: 8px;
          padding: 0 16px;
          border-radius: 16px;
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.88);
          color: #181511;
          outline: none;
          transition: border-color 180ms ease, box-shadow 180ms ease;
        }

        .score-input:focus {
          border-color: rgba(242, 108, 79, 0.52);
          box-shadow: 0 0 0 4px rgba(242, 108, 79, 0.1);
        }

        .save-button {
          margin-top: 18px;
        }

        .save-button:disabled {
          cursor: wait;
          opacity: 0.76;
        }

        .rating-feedback {
          margin-top: 16px;
          color: #1f6a55;
        }

        .playlist-actions,
        .playlist-create-row {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 10px;
          margin-top: 18px;
        }

        .playlist-select,
        .playlist-input {
          width: 100%;
          min-height: 46px;
          padding: 0 14px;
          border-radius: 16px;
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.88);
          color: #181511;
          outline: none;
        }

        .playlist-action-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 46px;
          padding: 0 16px;
          border: none;
          border-radius: 999px;
          color: #fff8f1;
          background: linear-gradient(135deg, #18110e 0%, #3a261d 100%);
          cursor: pointer;
        }

        .playlist-action-button:disabled {
          cursor: not-allowed;
          opacity: 0.55;
        }

        .playlist-feedback,
        .mini-playlist-player p,
        .mini-queue p {
          margin: 14px 0 0;
          color: #5e5851;
          line-height: 1.7;
        }

        .playlist-feedback {
          color: #1f6a55;
        }

        .mini-playlist-player {
          margin-top: 18px;
          padding: 18px;
          border-radius: 22px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.72);
        }

        .playlist-now-label {
          margin: 0 0 8px;
          color: #a24e37;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }

        .mini-playlist-player h3 {
          margin: 0;
          color: #181511;
          font-size: 22px;
          letter-spacing: -0.03em;
        }

        .playlist-controls {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 16px;
        }

        .playlist-controls button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 44px;
          height: 44px;
          border: none;
          border-radius: 999px;
          color: #fff8f1;
          background: #18110e;
          cursor: pointer;
        }

        .playlist-controls button:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        .playlist-controls .playlist-mode-active {
          background: linear-gradient(135deg, #a24e37 0%, #f26c4f 100%);
        }

        .mini-queue {
          display: grid;
          gap: 8px;
          margin-top: 16px;
        }

        .mini-queue button {
          display: grid;
          gap: 4px;
          width: 100%;
          padding: 12px 14px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.78);
          color: #181511;
          text-align: left;
          cursor: pointer;
        }

        .mini-queue .mini-queue-active {
          border-color: rgba(242, 108, 79, 0.35);
          background: rgba(242, 108, 79, 0.1);
        }

        .mini-queue small {
          color: #756b62;
        }

        .playlist-full-link {
          margin-top: 16px;
        }

        .comment-form {
          display: grid;
          gap: 12px;
          margin-top: 18px;
        }

        .comment-label {
          color: #433d37;
          font-size: 14px;
          font-weight: 600;
        }

        .comment-input {
          width: 100%;
          min-height: 132px;
          resize: vertical;
          padding: 14px 16px;
          border-radius: 18px;
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.88);
          color: #181511;
          outline: none;
          line-height: 1.7;
          transition: border-color 180ms ease, box-shadow 180ms ease;
        }

        .comment-input:focus {
          border-color: rgba(242, 108, 79, 0.52);
          box-shadow: 0 0 0 4px rgba(242, 108, 79, 0.1);
        }

        .comment-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
        }

        .comment-count,
        .comment-meta span {
          color: #7b7168;
          font-size: 13px;
        }

        .comment-note,
        .comment-feedback,
        .comments-empty p,
        .comment-item p {
          margin: 0;
          color: #5e5851;
          line-height: 1.75;
        }

        .comment-note,
        .comment-feedback,
        .comments-empty {
          margin-top: 18px;
        }

        .comment-feedback {
          color: #1f6a55;
        }

        .comments-empty,
        .comment-item {
          padding: 18px;
          border-radius: 20px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.7);
        }

        .comment-list {
          display: grid;
          gap: 12px;
          margin-top: 18px;
        }

        .comment-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
          margin-bottom: 10px;
        }

        .comment-meta strong {
          color: #181511;
        }

        .info-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
          margin-top: 18px;
        }

        .info-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 14px 16px;
          border-radius: 18px;
          background: rgba(255, 255, 255, 0.72);
          border: 1px solid rgba(28, 28, 28, 0.08);
        }

        .info-row span {
          color: #6e665f;
        }

        .info-row strong {
          color: #181511;
          word-break: break-all;
          text-align: right;
          display: inline-flex;
          justify-content: flex-end;
        }

        .secondary-link {
          margin-top: 18px;
        }

        .page-shell {
          max-width: 1360px;
          padding: 28px 24px 72px;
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

        .page-stack {
          max-width: 1280px;
          margin: 0 auto;
        }

        .back-link,
        .status-panel,
        .surface-card,
        .hero-grid {
          border-color: rgba(255, 255, 255, 0.11);
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.24);
          color: #f6fff7;
          backdrop-filter: blur(22px);
        }

        .hero-grid {
          background:
            radial-gradient(circle at 12% 0%, rgba(82, 227, 255, 0.13), transparent 34%),
            radial-gradient(circle at 88% 18%, rgba(183, 255, 74, 0.1), transparent 28%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
        }

        .back-link,
        .artist-profile-link,
        .secondary-link {
          color: rgba(246, 255, 247, 0.78);
          background: rgba(255, 255, 255, 0.065);
          border-color: rgba(255, 255, 255, 0.1);
        }

        .status-eyebrow,
        .eyebrow,
        .section-eyebrow,
        .stat-label,
        .mini-card span,
        .playlist-now-label {
          color: #b7ff4a;
        }

        .status-panel h1,
        .page-title,
        .section-head h2,
        .stat-value,
        .mini-card strong,
        .panel-copy h3,
        .mini-playlist-player h3,
        .comment-meta strong,
        .info-row strong,
        .related-body strong {
          color: #f6fff7;
        }

        .page-title {
          letter-spacing: 0;
          line-height: 1.02;
        }

        .status-panel p:last-child,
        .artist-line,
        .hero-description,
        .section-copy,
        .rating-note,
        .rating-feedback,
        .panel-copy p,
        .playlist-feedback,
        .mini-playlist-player p,
        .mini-queue p,
        .comment-note,
        .comment-feedback,
        .comments-empty p,
        .comment-item p,
        .info-row span,
        .related-body span,
        .related-body small,
        .comment-count,
        .comment-meta span {
          color: rgba(246, 255, 247, 0.62);
        }

        .stat-card,
        .mini-card,
        .rating-panel,
        .mini-playlist-player,
        .comments-empty,
        .comment-item,
        .info-row,
        .related-track,
        .mini-queue button,
        .playlist-select,
        .playlist-input,
        .score-input,
        .comment-input {
          border-color: rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          color: #f6fff7;
        }

        .cover-shell,
        .related-cover {
          background: #06090b;
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        .cover-glow {
          background: rgba(82, 227, 255, 0.12);
        }

        .surface-card:hover,
        .related-track:hover {
          border-color: rgba(82, 227, 255, 0.28);
          box-shadow: 0 34px 90px rgba(0, 0, 0, 0.34);
        }

        .score-label,
        .comment-label {
          color: rgba(246, 255, 247, 0.78);
        }

        .score-input::placeholder,
        .comment-input::placeholder,
        .playlist-input::placeholder {
          color: rgba(246, 255, 247, 0.34);
        }

        .score-input:focus,
        .comment-input:focus {
          border-color: rgba(82, 227, 255, 0.55);
          box-shadow: 0 0 0 4px rgba(82, 227, 255, 0.1);
        }

        .action-button,
        .save-button,
        .owner-action-button,
        .playlist-action-button {
          color: #06100b;
          background: linear-gradient(135deg, #b7ff4a, #52e3ff);
          box-shadow: 0 18px 36px rgba(82, 227, 255, 0.16);
        }

        .owner-danger-button {
          color: #ffd3d7;
          background: rgba(255, 90, 102, 0.15);
          border-color: rgba(255, 90, 102, 0.24);
        }

        .playlist-controls button {
          color: #f6fff7;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        .playlist-controls .playlist-mode-active,
        .mini-queue .mini-queue-active {
          border-color: rgba(82, 227, 255, 0.38);
          background: rgba(82, 227, 255, 0.12);
        }

        .playlist-feedback,
        .comment-feedback,
        .rating-feedback,
        .owner-feedback {
          color: #d9ff9a;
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

        @media (max-width: 1024px) {
          .hero-grid,
          .content-grid {
            grid-template-columns: 1fr;
          }

          .cover-shell {
            max-width: 520px;
          }
        }

        @media (max-width: 720px) {
          .page-shell {
            padding: 14px 14px 40px;
          }

          .hero-grid,
          .surface-card,
          .status-panel {
            padding: 20px;
            border-radius: 24px;
          }

          .page-title {
            font-size: clamp(34px, 12vw, 52px);
          }

          .artist-line,
          .hero-description,
          .section-copy,
          .rating-note,
          .rating-feedback,
          .panel-copy p {
            font-size: 15px;
            line-height: 1.72;
          }

          .meta-row {
            display: grid;
            grid-template-columns: 1fr;
          }

          .detail-skeleton-grid {
            grid-template-columns: 1fr;
          }

          .meta-row :global(span) {
            width: 100%;
            justify-content: flex-start;
            text-align: left;
          }

          .hero-stats,
          .mini-stats {
            grid-template-columns: 1fr;
          }

          .section-head,
          .rating-toolbar,
          .info-row {
            align-items: stretch;
            flex-direction: column;
          }

          .action-button,
          .save-button,
          .secondary-link {
            width: 100%;
          }

          .rating-panel {
            padding: 18px;
            border-radius: 20px;
          }

          .panel-copy h3 {
            font-size: 22px;
          }

          .score-input {
            min-height: 48px;
          }

          .info-row strong {
            justify-content: flex-start;
            text-align: left;
          }
        }
      `}</style>
    </>
  );
}
