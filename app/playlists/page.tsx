"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CoverPlaceholder } from "@/components/cover-placeholder";
import {
  EditIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PlaylistAddIcon,
  PlusIcon,
  PreviousIcon,
  RepeatIcon,
  ShuffleIcon,
  TrashIcon,
} from "@/components/player-icons";
import { StatusTag } from "@/components/status-tag";
import { getSafeUser, getViewerRole } from "@/utils/supabase/auth";
import { createClient } from "@/utils/supabase/client";
import type {
  PlaylistRecord,
  PlaylistTrackWithTrack,
  TrackRecord,
} from "@/utils/supabase/config";

type ViewerRole = "listener" | "artist";
type PlayMode = "sequence" | "repeat-one" | "shuffle";

type PlaylistTrackItem = PlaylistTrackWithTrack & {
  tracks: TrackRecord;
};

type SupabaseLikeError = {
  code?: string;
  message?: string;
};

const modeLabels: Record<PlayMode, string> = {
  sequence: "顺序播放",
  "repeat-one": "单曲循环",
  shuffle: "随机播放",
};

function normalizePlaylistItems(items: PlaylistTrackWithTrack[]) {
  return items.filter((item): item is PlaylistTrackItem => Boolean(item.tracks));
}

function isDuplicatePlaylistTrackError(error: SupabaseLikeError | null) {
  return error?.code === "23505" || error?.message?.toLowerCase().includes("duplicate");
}

export default function PlaylistsPage() {
  const [supabase] = useState(() => createClient());
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [viewerRole, setViewerRole] = useState<ViewerRole>("listener");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("正在读取你的歌单...");
  const [playlists, setPlaylists] = useState<PlaylistRecord[]>([]);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<number | null>(null);
  const [playlistItems, setPlaylistItems] = useState<PlaylistTrackItem[]>([]);
  const [tracks, setTracks] = useState<TrackRecord[]>([]);
  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [trackFilter, setTrackFilter] = useState("");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [playMode, setPlayMode] = useState<PlayMode>("sequence");
  const [isPlaying, setIsPlaying] = useState(false);
  const [acting, setActing] = useState(false);

  const selectedPlaylist = playlists.find((playlist) => playlist.id === selectedPlaylistId) ?? null;
  const currentItem = playlistItems[currentIndex] ?? null;

  const filteredTracks = useMemo(() => {
    const keyword = trackFilter.trim().toLowerCase();
    const existingTrackIds = new Set(playlistItems.map((item) => item.track_id));

    return tracks.filter((track) => {
      if (existingTrackIds.has(track.id)) {
        return false;
      }

      if (!keyword) {
        return true;
      }

      return (
        track.title.toLowerCase().includes(keyword) ||
        track.artist_name.toLowerCase().includes(keyword)
      );
    });
  }, [playlistItems, trackFilter, tracks]);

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
        setMessage(`歌单歌曲读取失败：${error.message}`);
        return;
      }

      const nextItems = normalizePlaylistItems((data ?? []) as unknown as PlaylistTrackWithTrack[]);
      setPlaylistItems(nextItems);
      setCurrentIndex(0);
      setIsPlaying(false);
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
        setMessage(`歌单读取失败：${error.message}`);
        return;
      }

      const nextPlaylists = (data ?? []) as PlaylistRecord[];
      const nextSelected = preferredPlaylistId ?? nextPlaylists[0]?.id ?? null;

      setPlaylists(nextPlaylists);
      setSelectedPlaylistId(nextSelected);

      const selected = nextPlaylists.find((playlist) => playlist.id === nextSelected) ?? null;
      setRenameValue(selected?.name ?? "");

      if (nextSelected) {
        await loadPlaylistItems(nextSelected);
      } else {
        setPlaylistItems([]);
        setCurrentIndex(0);
      }
    },
    [loadPlaylistItems, supabase]
  );

  const syncPlaylistPositions = useCallback(
    async (items: PlaylistTrackItem[]) => {
      const updates = await Promise.all(
        items.map((item, position) =>
          supabase.from("playlist_tracks").update({ position }).eq("id", item.id)
        )
      );

      return updates.find((result) => result.error)?.error ?? null;
    },
    [supabase]
  );

  useEffect(() => {
    const loadInitialData = async () => {
      const { user, error: userError } = await getSafeUser(supabase);

      if (userError) {
        setLoading(false);
        setMessage("暂时无法确认登录状态，请检查 Supabase 连接后刷新重试。");
        return;
      }

      if (!user) {
        setLoading(false);
        setMessage("请先登录账号再管理歌单。");
        return;
      }

      setViewerId(user.id);
      const { role } = await getViewerRole(supabase, user);
      setViewerRole(role);

      const { data: trackData, error: trackError } = await supabase
        .from("tracks")
        .select("id, title, artist_name, description, cover_url, audio_url, status, created_at, created_by")
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (trackError) {
        setLoading(false);
        setMessage(`歌曲读取失败：${trackError.message}`);
        return;
      }

      setTracks((trackData ?? []) as TrackRecord[]);
      await loadPlaylists(null);
      setLoading(false);
      setMessage("");
    };

    void loadInitialData();
  }, [loadPlaylists, supabase]);

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio || !currentItem) {
      return;
    }

    audio.load();

    if (isPlaying) {
      void audio.play().catch(() => setIsPlaying(false));
    }
  }, [currentItem, isPlaying]);

  const createPlaylist = async () => {
    if (!viewerId || !newPlaylistName.trim()) {
      setMessage("请先输入歌单名。");
      return;
    }

    setActing(true);
    const { data, error } = await supabase
      .from("playlists")
      .insert({
        user_id: viewerId,
        name: newPlaylistName.trim(),
      })
      .select("id, user_id, name, created_at, updated_at")
      .single();

    setActing(false);

    if (error) {
      setMessage(`创建歌单失败：${error.message}`);
      return;
    }

    setNewPlaylistName("");
    setMessage("歌单已创建。");
    await loadPlaylists((data as PlaylistRecord).id);
  };

  const renamePlaylist = async () => {
    if (!selectedPlaylist || !renameValue.trim()) {
      return;
    }

    setActing(true);
    const { error } = await supabase
      .from("playlists")
      .update({ name: renameValue.trim(), updated_at: new Date().toISOString() })
      .eq("id", selectedPlaylist.id);

    setActing(false);

    if (error) {
      setMessage(`修改歌单名失败：${error.message}`);
      return;
    }

    setMessage("歌单名已更新。");
    await loadPlaylists(selectedPlaylist.id);
  };

  const deletePlaylist = async () => {
    if (!selectedPlaylist) {
      return;
    }

    const confirmed = window.confirm(`确定删除歌单「${selectedPlaylist.name}」吗？歌单里的歌曲关系也会一起删除。`);
    if (!confirmed) {
      return;
    }

    setActing(true);
    const { error } = await supabase.from("playlists").delete().eq("id", selectedPlaylist.id);
    setActing(false);

    if (error) {
      setMessage(`删除歌单失败：${error.message}`);
      return;
    }

    const nextPlaylist = playlists.find((playlist) => playlist.id !== selectedPlaylist.id) ?? null;
    setMessage("歌单已删除。");
    await loadPlaylists(nextPlaylist?.id ?? null);
  };

  const addTrackToPlaylist = async (trackId: number) => {
    if (!selectedPlaylist) {
      setMessage("请先创建或选择一个歌单。");
      return;
    }

    setActing(true);
    const { error } = await supabase.from("playlist_tracks").insert({
      playlist_id: selectedPlaylist.id,
      track_id: trackId,
      position: playlistItems.length,
    });

    setActing(false);

    if (error) {
      if (isDuplicatePlaylistTrackError(error)) {
        setMessage("这首歌已经在当前歌单里了。");
        return;
      }

      setMessage(`添加歌曲失败：${error.message}`);
      return;
    }

    setMessage("歌曲已加入歌单。");
    await loadPlaylistItems(selectedPlaylist.id);
  };

  const removeTrackFromPlaylist = async (playlistTrackId: number) => {
    if (!selectedPlaylist) {
      return;
    }

    const removeIndex = playlistItems.findIndex((item) => item.id === playlistTrackId);
    const nextItems = playlistItems.filter((item) => item.id !== playlistTrackId);
    const shouldKeepPlaying = isPlaying && removeIndex !== currentIndex && nextItems.length > 0;
    const nextIndex = Math.min(currentIndex, Math.max(nextItems.length - 1, 0));

    setActing(true);
    const { error } = await supabase.from("playlist_tracks").delete().eq("id", playlistTrackId);

    if (error) {
      setActing(false);
      setMessage(`移除歌曲失败：${error.message}`);
      return;
    }

    const syncError = await syncPlaylistPositions(nextItems);
    setActing(false);

    if (syncError) {
      setMessage(`歌曲已移除，但顺序保存失败：${syncError.message}`);
      await loadPlaylistItems(selectedPlaylist.id);
      return;
    }

    setPlaylistItems(nextItems);
    setCurrentIndex(nextIndex);
    setIsPlaying(shouldKeepPlaying);
    setMessage("歌曲已从歌单移除。");
  };

  const moveTrack = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;

    if (!selectedPlaylist || !playlistItems[index] || !playlistItems[targetIndex]) {
      return;
    }

    const reorderedItems = [...playlistItems];
    const [current] = reorderedItems.splice(index, 1);
    reorderedItems.splice(targetIndex, 0, current);
    const nextCurrentIndex =
      currentIndex === index
        ? targetIndex
        : currentIndex === targetIndex
          ? index
          : currentIndex;

    setPlaylistItems(reorderedItems);
    setCurrentIndex(nextCurrentIndex);
    setActing(true);

    const syncError = await syncPlaylistPositions(reorderedItems);
    setActing(false);

    if (syncError) {
      setMessage(`顺序保存失败：${syncError.message}`);
      await loadPlaylistItems(selectedPlaylist.id);
      return;
    }

    setMessage("歌单顺序已保存。");
  };

  const recordCompletedPlay = async (trackId: number) => {
    if (!viewerId) {
      return;
    }

    const completedAt = new Date().toISOString();
    await supabase.from("track_play_events").insert({
      track_id: trackId,
      user_id: viewerId,
      completed_at: completedAt,
    });

    if (viewerRole === "listener") {
      await supabase.from("track_listens").upsert(
        {
          track_id: trackId,
          user_id: viewerId,
          completed_at: completedAt,
        },
        { onConflict: "track_id,user_id" }
      );
    }
  };

  const playAt = (index: number) => {
    if (!playlistItems[index]) {
      return;
    }

    setCurrentIndex(index);
    setIsPlaying(true);
  };

  const playNext = () => {
    if (playlistItems.length === 0) {
      return;
    }

    if (playMode === "shuffle" && playlistItems.length > 1) {
      let nextIndex = Math.floor(Math.random() * playlistItems.length);
      if (nextIndex === currentIndex) {
        nextIndex = (nextIndex + 1) % playlistItems.length;
      }
      playAt(nextIndex);
      return;
    }

    playAt((currentIndex + 1) % playlistItems.length);
  };

  const playPrevious = () => {
    if (playlistItems.length === 0) {
      return;
    }

    playAt((currentIndex - 1 + playlistItems.length) % playlistItems.length);
  };

  const togglePlayback = () => {
    const audio = audioRef.current;

    if (!audio || !currentItem) {
      return;
    }

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    void audio.play().then(() => setIsPlaying(true));
  };

  const handleEnded = async () => {
    if (!currentItem) {
      return;
    }

    await recordCompletedPlay(currentItem.track_id);

    if (playMode === "repeat-one") {
      const audio = audioRef.current;
      if (audio) {
        audio.currentTime = 0;
        await audio.play();
      }
      return;
    }

    playNext();
  };

  if (loading) {
    return (
      <main className="playlist-shell">
        <section className="status-panel">
          <p className="eyebrow">PLAYLISTS</p>
          <h1>正在加载歌单...</h1>
          <p>{message}</p>
        </section>
      </main>
    );
  }

  if (!viewerId) {
    return (
      <main className="playlist-shell">
        <section className="status-panel">
          <p className="eyebrow">PLAYLISTS</p>
          <h1>请先登录</h1>
          <p>{message}</p>
          <Link href="/login" className="primary-link">
            登录 / 注册
          </Link>
        </section>
      </main>
    );
  }

  return (
    <>
      <main className="playlist-shell">
        <section className="playlist-hero">
          <div>
            <Link href="/" className="back-link">
              返回首页
            </Link>
            <p className="eyebrow">PLAYLIST STUDIO</p>
            <h1>我的歌单</h1>
            <p>创建、编辑并播放你的私人歌单。普通用户和音乐人账号都可以使用。</p>
          </div>
          <div className="hero-metrics">
            <div>
              <strong>{playlists.length}</strong>
              <span>歌单</span>
            </div>
            <div>
              <strong>{playlistItems.length}</strong>
              <span>当前歌曲</span>
            </div>
            <div>
              <strong>{modeLabels[playMode]}</strong>
              <span>播放模式</span>
            </div>
          </div>
        </section>

        {message && <p className="feedback">{message}</p>}

        <section className="playlist-grid">
          <aside className="panel sidebar-panel">
            <div className="section-head">
              <div>
                <p className="eyebrow">LIBRARY</p>
                <h2>歌单列表</h2>
              </div>
              <PlaylistAddIcon size={26} />
            </div>

            <div className="create-row">
              <input
                value={newPlaylistName}
                onChange={(event) => setNewPlaylistName(event.target.value)}
                placeholder="新歌单名称"
              />
              <button type="button" onClick={createPlaylist} disabled={acting} aria-label="创建歌单">
                <PlusIcon size={20} />
              </button>
            </div>

            <div className="playlist-list">
              {playlists.length === 0 ? (
                <p className="empty-copy">还没有歌单，先创建一个。</p>
              ) : (
                playlists.map((playlist) => (
                  <button
                    key={playlist.id}
                    type="button"
                    className={`playlist-tab ${playlist.id === selectedPlaylistId ? "playlist-tab-active" : ""}`}
                    onClick={async () => {
                      setSelectedPlaylistId(playlist.id);
                      setRenameValue(playlist.name);
                      await loadPlaylistItems(playlist.id);
                    }}
                  >
                    <span>{playlist.name}</span>
                    <small>{new Date(playlist.created_at).toLocaleDateString()}</small>
                  </button>
                ))
              )}
            </div>
          </aside>

          <section className="panel editor-panel">
            {selectedPlaylist ? (
              <>
                <div className="section-head">
                  <div>
                    <p className="eyebrow">EDITOR</p>
                    <h2>{selectedPlaylist.name}</h2>
                  </div>
                  <StatusTag tone="muted">{playlistItems.length} 首</StatusTag>
                </div>

                <div className="rename-row">
                  <input
                    value={renameValue}
                    onChange={(event) => setRenameValue(event.target.value)}
                    placeholder="歌单名称"
                  />
                  <button type="button" onClick={renamePlaylist} disabled={acting}>
                    <EditIcon size={18} />
                    保存名称
                  </button>
                  <button
                    type="button"
                    className="delete-playlist-button"
                    onClick={deletePlaylist}
                    disabled={acting}
                  >
                    <TrashIcon size={18} />
                    删除歌单
                  </button>
                </div>

                <div className="player-card">
                  <div className="now-playing">
                    <div className="now-cover">
                      {currentItem?.tracks.cover_url ? (
                        <Image
                          src={currentItem.tracks.cover_url}
                          alt={`${currentItem.tracks.title} cover`}
                          width={160}
                          height={160}
                        />
                      ) : (
                        <CoverPlaceholder compact label="PLAY" />
                      )}
                    </div>
                    <div>
                      <p className="eyebrow">NOW PLAYING</p>
                      <h3>{currentItem?.tracks.title ?? "选择一首歌开始播放"}</h3>
                      <p>{currentItem?.tracks.artist_name ?? "歌单播放器已准备好"}</p>
                    </div>
                  </div>

                  <audio ref={audioRef} onEnded={handleEnded}>
                    {currentItem && <source src={currentItem.tracks.audio_url} type="audio/mpeg" />}
                  </audio>

                  <div className="controls">
                    <button type="button" onClick={playPrevious} disabled={playlistItems.length === 0} aria-label="上一首">
                      <PreviousIcon />
                    </button>
                    <button type="button" className="main-control" onClick={togglePlayback} disabled={!currentItem} aria-label={isPlaying ? "暂停" : "播放"}>
                      {isPlaying ? <PauseIcon size={30} /> : <PlayIcon size={30} />}
                    </button>
                    <button type="button" onClick={playNext} disabled={playlistItems.length === 0} aria-label="下一首">
                      <NextIcon />
                    </button>
                    <button
                      type="button"
                      className={playMode === "repeat-one" ? "mode-active" : ""}
                      onClick={() => setPlayMode(playMode === "repeat-one" ? "sequence" : "repeat-one")}
                      aria-label="单曲循环"
                    >
                      <RepeatIcon />
                    </button>
                    <button
                      type="button"
                      className={playMode === "shuffle" ? "mode-active" : ""}
                      onClick={() => setPlayMode(playMode === "shuffle" ? "sequence" : "shuffle")}
                      aria-label="随机播放"
                    >
                      <ShuffleIcon />
                    </button>
                  </div>
                </div>

                <div className="queue-list">
                  {playlistItems.length === 0 ? (
                    <p className="empty-copy">这个歌单还没有歌曲，从右侧曲库添加。</p>
                  ) : (
                    playlistItems.map((item, index) => (
                      <article key={item.id} className={`queue-item ${index === currentIndex ? "queue-item-active" : ""}`}>
                        <button type="button" className="queue-main" onClick={() => playAt(index)}>
                          <span>{String(index + 1).padStart(2, "0")}</span>
                          <strong>{item.tracks.title}</strong>
                          <small>{item.tracks.artist_name}</small>
                        </button>
                        <div className="queue-actions">
                          <button type="button" onClick={() => moveTrack(index, -1)} disabled={index === 0}>上移</button>
                          <button type="button" onClick={() => moveTrack(index, 1)} disabled={index === playlistItems.length - 1}>下移</button>
                          <button type="button" onClick={() => removeTrackFromPlaylist(item.id)} aria-label="移除歌曲">
                            <TrashIcon size={18} />
                          </button>
                        </div>
                      </article>
                    ))
                  )}
                </div>
              </>
            ) : (
              <div className="empty-panel">
                <p className="eyebrow">EDITOR</p>
                <h2>先创建一个歌单</h2>
                <p>创建后就可以添加歌曲、调整顺序并播放。</p>
              </div>
            )}
          </section>

          <aside className="panel track-picker">
            <div className="section-head">
              <div>
                <p className="eyebrow">TRACKS</p>
                <h2>添加歌曲</h2>
              </div>
              <PlusIcon size={24} />
            </div>

            <input
              value={trackFilter}
              onChange={(event) => setTrackFilter(event.target.value)}
              placeholder="搜索歌曲或作者"
              className="track-search"
            />

            <div className="pick-list">
              {filteredTracks.length === 0 ? (
                <p className="empty-copy">没有可添加的歌曲。</p>
              ) : (
                filteredTracks.map((track) => (
                  <article key={track.id} className="pick-item">
                    <div>
                      <strong>{track.title}</strong>
                      <span>{track.artist_name}</span>
                    </div>
                    <button type="button" onClick={() => addTrackToPlaylist(track.id)} disabled={!selectedPlaylist || acting}>
                      <PlusIcon size={18} />
                      添加
                    </button>
                  </article>
                ))
              )}
            </div>
          </aside>
        </section>
      </main>

      <style jsx>{`
        .playlist-shell {
          max-width: 1380px;
          margin: 0 auto;
          padding: 20px 20px 56px;
        }

        .playlist-hero,
        .panel,
        .status-panel {
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 251, 247, 0.86);
          box-shadow: 0 24px 60px rgba(31, 22, 18, 0.08);
          backdrop-filter: blur(18px);
        }

        .playlist-hero {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(320px, 0.72fr);
          gap: 24px;
          align-items: end;
          padding: 30px;
          border-radius: 34px;
        }

        .back-link,
        .primary-link {
          display: inline-flex;
          align-items: center;
          width: fit-content;
          min-height: 42px;
          padding: 0 16px;
          border-radius: 999px;
          text-decoration: none;
          color: #5f3428;
          background: rgba(255, 255, 255, 0.68);
          border: 1px solid rgba(28, 28, 28, 0.08);
        }

        .primary-link {
          margin-top: 18px;
          color: #fff8f1;
          background: linear-gradient(135deg, #18110e 0%, #3a261d 100%);
        }

        .eyebrow {
          margin: 18px 0 10px;
          color: #a24e37;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        h1,
        h2,
        h3,
        p {
          margin: 0;
        }

        h1 {
          color: #181511;
          font-size: clamp(44px, 7vw, 76px);
          line-height: 0.95;
          letter-spacing: -0.06em;
        }

        h2 {
          color: #181511;
          font-size: 28px;
          letter-spacing: -0.04em;
        }

        h3 {
          color: #181511;
          font-size: 24px;
          letter-spacing: -0.03em;
        }

        .playlist-hero p,
        .empty-copy,
        .empty-panel p,
        .now-playing p {
          margin-top: 14px;
          color: #5e5851;
          line-height: 1.75;
        }

        .hero-metrics {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
        }

        .hero-metrics div,
        .player-card,
        .queue-item,
        .pick-item,
        .create-row,
        .rename-row {
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.72);
        }

        .hero-metrics div {
          padding: 18px;
          border-radius: 22px;
        }

        .hero-metrics strong {
          display: block;
          color: #181511;
          font-size: 24px;
          line-height: 1.1;
        }

        .hero-metrics span {
          display: block;
          margin-top: 8px;
          color: #756b62;
          font-size: 13px;
        }

        .feedback {
          margin: 18px 0 0;
          color: #1f6a55;
        }

        .playlist-grid {
          display: grid;
          grid-template-columns: minmax(230px, 0.6fr) minmax(0, 1.3fr) minmax(280px, 0.76fr);
          gap: 18px;
          align-items: start;
          margin-top: 22px;
        }

        .panel,
        .status-panel {
          padding: 22px;
          border-radius: 28px;
        }

        .section-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 14px;
        }

        .create-row,
        .rename-row {
          display: flex;
          gap: 10px;
          padding: 10px;
          border-radius: 18px;
          margin-top: 18px;
        }

        input {
          min-width: 0;
          width: 100%;
          min-height: 44px;
          padding: 0 14px;
          border: 1px solid rgba(28, 28, 28, 0.1);
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.86);
          color: #181511;
          outline: none;
        }

        button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          min-height: 40px;
          border: none;
          border-radius: 999px;
          color: #181511;
          background: rgba(255, 255, 255, 0.78);
          cursor: pointer;
          transition: transform 180ms ease, opacity 180ms ease;
        }

        button:hover {
          transform: translateY(-1px);
        }

        button:disabled {
          cursor: not-allowed;
          opacity: 0.5;
        }

        .create-row button,
        .rename-row button,
        .pick-item button,
        .controls button {
          padding: 0 14px;
          background: #18110e;
          color: #fff8f1;
        }

        .rename-row .delete-playlist-button {
          background: #7f1d1d;
        }

        .playlist-list,
        .queue-list,
        .pick-list {
          display: grid;
          gap: 10px;
          margin-top: 18px;
        }

        .playlist-tab {
          align-items: flex-start;
          justify-content: flex-start;
          flex-direction: column;
          width: 100%;
          padding: 14px 16px;
          border-radius: 18px;
          text-align: left;
        }

        .playlist-tab span {
          font-weight: 800;
        }

        .playlist-tab small {
          margin-top: 6px;
          color: #756b62;
        }

        .playlist-tab-active {
          color: #fff8f1;
          background: linear-gradient(135deg, #18110e 0%, #3a261d 100%);
        }

        .playlist-tab-active small {
          color: rgba(255, 248, 241, 0.74);
        }

        .player-card {
          margin-top: 18px;
          padding: 18px;
          border-radius: 24px;
        }

        .now-playing {
          display: grid;
          grid-template-columns: 96px minmax(0, 1fr);
          gap: 16px;
          align-items: center;
        }

        .now-cover {
          overflow: hidden;
          width: 96px;
          aspect-ratio: 1 / 1;
          border-radius: 18px;
          background: rgba(24, 17, 14, 0.06);
        }

        .now-cover img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          object-position: center;
        }

        .controls {
          display: flex;
          gap: 10px;
          flex-wrap: wrap;
          margin-top: 18px;
        }

        .controls .main-control {
          min-width: 56px;
          min-height: 56px;
        }

        .controls .mode-active {
          background: linear-gradient(135deg, #a24e37 0%, #f26c4f 100%);
        }

        .queue-item {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 12px;
          align-items: center;
          padding: 12px;
          border-radius: 18px;
        }

        .queue-item-active {
          border-color: rgba(242, 108, 79, 0.34);
          background: rgba(242, 108, 79, 0.1);
        }

        .queue-main {
          display: grid;
          grid-template-columns: 42px minmax(0, 1fr);
          justify-content: stretch;
          width: 100%;
          text-align: left;
          background: transparent;
        }

        .queue-main span {
          color: #a24e37;
          font-weight: 800;
        }

        .queue-main strong,
        .queue-main small {
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .queue-main small {
          grid-column: 2;
          color: #756b62;
        }

        .queue-actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          justify-content: flex-end;
        }

        .queue-actions button {
          padding: 0 12px;
        }

        .track-search {
          margin-top: 18px;
        }

        .pick-item {
          display: flex;
          justify-content: space-between;
          gap: 14px;
          align-items: center;
          padding: 14px;
          border-radius: 18px;
        }

        .pick-item div {
          display: grid;
          gap: 6px;
        }

        .pick-item span {
          color: #756b62;
          font-size: 14px;
        }

        .playlist-shell {
          position: relative;
          max-width: 1360px;
          padding: 28px 24px 72px;
        }

        .playlist-hero,
        .panel,
        .status-panel {
          border-color: rgba(255, 255, 255, 0.11);
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.24);
          color: #f6fff7;
          backdrop-filter: blur(22px);
        }

        .playlist-hero {
          background:
            radial-gradient(circle at 12% 0%, rgba(82, 227, 255, 0.13), transparent 34%),
            radial-gradient(circle at 88% 18%, rgba(183, 255, 74, 0.1), transparent 28%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
        }

        .back-link,
        .primary-link {
          border-color: rgba(255, 255, 255, 0.1);
          color: rgba(246, 255, 247, 0.78);
          background: rgba(255, 255, 255, 0.065);
        }

        .primary-link,
        .create-row button,
        .rename-row button,
        .pick-item button,
        .controls button {
          color: #06100b;
          background: linear-gradient(135deg, #b7ff4a, #52e3ff);
          box-shadow: 0 18px 36px rgba(82, 227, 255, 0.16);
        }

        .eyebrow {
          color: #b7ff4a;
        }

        h1,
        h2,
        h3,
        .hero-metrics strong,
        .playlist-tab span,
        .queue-main strong,
        .pick-item strong {
          color: #f6fff7;
        }

        h1 {
          letter-spacing: 0;
          line-height: 1.02;
        }

        .playlist-hero p,
        .empty-copy,
        .empty-panel p,
        .now-playing p,
        .hero-metrics span,
        .playlist-tab small,
        .queue-main small,
        .pick-item span {
          color: rgba(246, 255, 247, 0.62);
        }

        .hero-metrics div,
        .player-card,
        .queue-item,
        .pick-item,
        .create-row,
        .rename-row,
        .playlist-tab,
        input,
        button {
          border-color: rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          color: #f6fff7;
        }

        input::placeholder {
          color: rgba(246, 255, 247, 0.34);
        }

        input:focus {
          border-color: rgba(82, 227, 255, 0.55);
          box-shadow: 0 0 0 4px rgba(82, 227, 255, 0.1);
        }

        .playlist-tab-active,
        .queue-item-active,
        .controls .mode-active {
          border-color: rgba(82, 227, 255, 0.38);
          background: rgba(82, 227, 255, 0.12);
        }

        .playlist-tab-active small {
          color: rgba(246, 255, 247, 0.62);
        }

        .now-cover {
          background: #06090b;
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        .rename-row .delete-playlist-button {
          color: #ffd3d7;
          background: rgba(255, 90, 102, 0.15);
          border: 1px solid rgba(255, 90, 102, 0.24);
          box-shadow: none;
        }

        .feedback {
          color: #d9ff9a;
        }

        .queue-main span {
          color: #b7ff4a;
        }

        @media (max-width: 1120px) {
          .playlist-hero,
          .playlist-grid {
            grid-template-columns: 1fr;
          }

          .hero-metrics {
            grid-template-columns: repeat(3, minmax(0, 1fr));
          }
        }

        @media (max-width: 720px) {
          .playlist-shell {
            padding: 14px 14px 42px;
          }

          .playlist-hero,
          .panel,
          .status-panel {
            padding: 18px;
            border-radius: 22px;
          }

          h1 {
            font-size: clamp(36px, 12vw, 54px);
          }

          .hero-metrics,
          .now-playing,
          .queue-item {
            grid-template-columns: 1fr;
          }

          .rename-row,
          .create-row,
          .pick-item {
            flex-direction: column;
            align-items: stretch;
          }

          .now-cover,
          .controls button,
          .pick-item button,
          .rename-row button,
          .create-row button {
            width: 100%;
          }
        }
      `}</style>
    </>
  );
}
