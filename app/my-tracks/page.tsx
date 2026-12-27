"use client";
import { loginHref } from "@/utils/navigation";

import { coverSrc } from "@/utils/media";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CoverCropper } from "@/components/cover-cropper";
import { CoverPlaceholder } from "@/components/cover-placeholder";
import { StatusTag } from "@/components/status-tag";
import { getSafeUser, getViewerRole } from "@/utils/supabase/auth";
import { createClient } from "@/utils/supabase/client";
import { TRACK_ASSETS_BUCKET, type TrackRecord, type TrackStatus } from "@/utils/supabase/config";
import {
  AUDIO_ACCEPT,
  COVER_ACCEPT,
  extractTrackAssetPath,
  sanitizeFileName,
  validateAudioFile,
  validateCoverFile,
} from "@/utils/track-assets";

type EditForm = {
  title: string;
  artist_name: string;
  description: string;
  coverFile: File | null;
  audioFile: File | null;
};

type StatusFilter = "all" | TrackStatus;

export default function MyTracksPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());
  const [tracks, setTracks] = useState<TrackRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("正在读取你的作品...");
  const [actingId, setActingId] = useState<number | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [titleFilter, setTitleFilter] = useState("");
  const [artistIdFilter, setArtistIdFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [editCoverToCrop, setEditCoverToCrop] = useState<File | null>(null);
  const [editForm, setEditForm] = useState<EditForm>({
    title: "",
    artist_name: "",
    description: "",
    coverFile: null,
    audioFile: null,
  });

  useEffect(() => {
    const loadMyTracks = async () => {
      const { user, error: userError } = await getSafeUser(supabase);

      if (userError) {
        setMessage("暂时无法确认登录状态，请检查 Supabase 连接后刷新重试。");
        setLoading(false);
        return;
      }

      if (!user) {
        setMessage("你还没有登录，正在返回登录页...");
        setLoading(false);
        router.replace(loginHref("/my-tracks"));
        return;
      }

      const { role } = await getViewerRole(supabase, user);

      if (role !== "artist") {
        setMessage("这里只有音乐人可以进入，正在返回首页...");
        setLoading(false);
        router.replace("/");
        return;
      }

      const { data, error } = await supabase
        .from("tracks")
        .select(
          "id, title, artist_name, description, cover_url, audio_url, audio_version, status, created_at, created_by, rights_confirmed, rights_confirmed_at, audio_file_size, cover_file_size, audio_mime_type, cover_mime_type"
        )
        .eq("created_by", user.id)
        .order("created_at", { ascending: false });

      if (error) {
        setMessage(`读取作品失败：${error.message}`);
        setLoading(false);
        return;
      }

      setTracks((data ?? []) as TrackRecord[]);
      setLoading(false);
      setMessage("");
    };

    void loadMyTracks();
  }, [router, supabase]);

  const handleStatusChange = async (trackId: number, nextStatus: TrackStatus) => {
    setActingId(trackId);
    setMessage("");

    const { error } = await supabase.from("tracks").update({ status: nextStatus }).eq("id", trackId).select("id").single();

    setActingId(null);

    if (error) {
      setMessage(`更新状态失败：${error.message}`);
      return;
    }

    setTracks((current) =>
      current.map((track) => (track.id === trackId ? { ...track, status: nextStatus } : track))
    );
    setMessage(nextStatus === "published" ? "作品已重新发布。" : "作品已下架，当前只对你自己可见。");
  };

  const handleDelete = async (track: TrackRecord) => {
    if (!window.confirm(`确定删除《${track.title}》吗？删除后无法恢复。`)) {
      return;
    }

    setActingId(track.id);
    setMessage("");

    const { error } = await supabase.from("tracks").delete().eq("id", track.id);

    setActingId(null);

    if (error) {
      setMessage(`删除作品失败：${error.message}`);
      return;
    }

    const assetPaths = [extractTrackAssetPath(track.audio_url), extractTrackAssetPath(track.cover_url)].filter(
      (path): path is string => Boolean(path)
    );
    const cleanupError = await cleanupAssetPaths(assetPaths);

    setTracks((current) => current.filter((currentTrack) => currentTrack.id !== track.id));
    if (editingId === track.id) {
      setEditingId(null);
    }
    setMessage(cleanupError ? `作品已删除，但文件清理失败：${cleanupError.message}` : "作品已删除。");
  };

  const handleStartEdit = (track: TrackRecord) => {
    setEditingId(track.id);
    setEditForm({
      title: track.title,
      artist_name: track.artist_name,
      description: track.description ?? "",
      coverFile: null,
      audioFile: null,
    });
    setEditCoverToCrop(null);
    setMessage("");
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditForm({
      title: "",
      artist_name: "",
      description: "",
      coverFile: null,
      audioFile: null,
    });
    setEditCoverToCrop(null);
  };

  const uploadReplacementAsset = async (
    folder: "audio" | "covers",
    userId: string,
    file: File,
    fallbackContentType: string
  ) => {
    const safeName = sanitizeFileName(file.name);
    const path = `${folder}/${userId}/${crypto.randomUUID()}-${safeName}`;
    const { error } = await supabase.storage.from(TRACK_ASSETS_BUCKET).upload(path, file, {
      cacheControl: "3600",
      contentType: file.type || fallbackContentType,
      upsert: false,
    });

    if (error) {
      throw new Error(error.message);
    }

    return path;
  };

  const cleanupAssetPaths = async (paths: string[]) => {
    if (paths.length === 0) {
      return null;
    }

    const { error } = await supabase.storage.from(TRACK_ASSETS_BUCKET).remove([...new Set(paths)]);
    return error;
  };

  const handleSaveEdit = async (track: TrackRecord) => {
    if (!editForm.title.trim() || !editForm.artist_name.trim()) {
      setMessage("歌曲名称和作者不能为空。");
      return;
    }

    if (editForm.coverFile) {
      const coverValidationError = validateCoverFile(editForm.coverFile);
      if (coverValidationError) {
        setMessage(coverValidationError);
        return;
      }
    }

    if (editCoverToCrop) {
      setMessage("请先确认封面裁剪，或重新选择封面。");
      return;
    }

    if (editForm.audioFile) {
      const audioValidationError = validateAudioFile(editForm.audioFile);
      if (audioValidationError) {
        setMessage(audioValidationError);
        return;
      }
    }

    setActingId(track.id);
    setMessage("");

    const payload: Partial<TrackRecord> = {
      title: editForm.title.trim(),
      artist_name: editForm.artist_name.trim(),
      description: editForm.description.trim() || null,
    };

    const newAssetPaths: string[] = [];
    const oldAssetPaths: string[] = [];

    try {
      if (editForm.coverFile) {
        const uploadedCover = await uploadReplacementAsset(
          "covers",
          track.created_by,
          editForm.coverFile,
          "image/jpeg"
        );
        newAssetPaths.push(uploadedCover);
        payload.cover_url = uploadedCover;
        payload.cover_file_size = editForm.coverFile.size;
        payload.cover_mime_type = editForm.coverFile.type || "image/jpeg";

        const oldCoverPath = extractTrackAssetPath(track.cover_url);
        if (oldCoverPath) {
          oldAssetPaths.push(oldCoverPath);
        }
      }

      if (editForm.audioFile) {
        const uploadedAudio = await uploadReplacementAsset(
          "audio",
          track.created_by,
          editForm.audioFile,
          "audio/mpeg"
        );
        newAssetPaths.push(uploadedAudio);
        payload.audio_url = uploadedAudio;
        payload.audio_file_size = editForm.audioFile.size;
        payload.audio_mime_type = editForm.audioFile.type || "audio/mpeg";

        const oldAudioPath = extractTrackAssetPath(track.audio_url);
        if (oldAudioPath) {
          oldAssetPaths.push(oldAudioPath);
        }
      }

      const { data: updated, error } = await supabase.from("tracks").update(payload)
        .eq("id", track.id).select("audio_version").single();

      if (error) {
        await cleanupAssetPaths(newAssetPaths);
        setMessage(`保存修改失败：${error.message}`);
        return;
      }

      const cleanupError = await cleanupAssetPaths(oldAssetPaths);

      setTracks((current) =>
        current.map((currentTrack) =>
          currentTrack.id === track.id ? { ...currentTrack, ...payload, audio_version: updated.audio_version } : currentTrack
        )
      );
      setEditingId(null);
      setEditForm({
        title: "",
        artist_name: "",
        description: "",
        coverFile: null,
        audioFile: null,
      });
      setEditCoverToCrop(null);
      setMessage(
        cleanupError
          ? `作品信息已更新，但旧文件清理失败：${cleanupError.message}`
          : "作品信息已更新。"
      );
    } catch (error) {
      await cleanupAssetPaths(newAssetPaths);
      setMessage(error instanceof Error ? `保存修改失败：${error.message}` : "保存修改失败。");
    } finally {
      setActingId(null);
    }
  };

  const normalizedTitleFilter = titleFilter.trim().toLowerCase();
  const normalizedArtistIdFilter = artistIdFilter.trim().toLowerCase();

  const filteredTracks = tracks.filter((track) => {
    const matchesTitle = normalizedTitleFilter
      ? track.title.toLowerCase().includes(normalizedTitleFilter)
      : true;
    const matchesArtistId = normalizedArtistIdFilter
      ? track.artist_name.toLowerCase().includes(normalizedArtistIdFilter)
      : true;
    const matchesStatus = statusFilter === "all" ? true : track.status === statusFilter;

    return matchesTitle && matchesArtistId && matchesStatus;
  });

  const publishedCount = tracks.filter((track) => track.status === "published").length;
  const draftCount = tracks.filter((track) => track.status !== "published").length;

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

          <section className="hero-panel">
            <div className="hero-copy">
              <p className="eyebrow">ARTIST LIBRARY</p>
              <h1 className="page-title">我的作品</h1>
              <p className="page-copy">
                这里是你的创作者工作台。你可以查看自己上传过的作品，继续发布、下架、编辑信息，或者删除不再需要的内容。
              </p>

              <div className="metrics-row">
                <div className="metric-card">
                  <span className="metric-label">全部作品</span>
                  <strong className="metric-value">{tracks.length}</strong>
                </div>
                <div className="metric-card">
                  <span className="metric-label">已发布</span>
                  <strong className="metric-value">{publishedCount}</strong>
                </div>
                <div className="metric-card">
                  <span className="metric-label">未发布</span>
                  <strong className="metric-value">{draftCount}</strong>
                </div>
              </div>
            </div>

            <div className="hero-actions">
              <Link href="/upload" className="primary-link">
                继续上传
              </Link>
              <Link href="/" className="secondary-link">
                返回首页
              </Link>
            </div>
          </section>

          <section className="toolbar-card">
            <div className="toolbar-head">
              <div>
                <p className="section-eyebrow">FILTERS</p>
                <h2>筛选作品</h2>
              </div>
              <span className="toolbar-note">只查看当前音乐人账号上传的内容</span>
            </div>

            <div className="filter-grid">
              <div className="filter-group">
                <label className="field-label" htmlFor="my-track-title-filter">
                  歌曲名搜索
                </label>
                <input
                  id="my-track-title-filter"
                  type="text"
                  value={titleFilter}
                  onChange={(event) => setTitleFilter(event.target.value)}
                  placeholder="搜索你自己的歌曲名"
                  className="field-input"
                />
              </div>

              <div className="filter-group">
                <label className="field-label" htmlFor="my-track-artist-id-filter">
                  音乐人名搜索
                </label>
                <input
                  id="my-track-artist-id-filter"
                  type="text"
                  value={artistIdFilter}
                  onChange={(event) => setArtistIdFilter(event.target.value)}
                  placeholder="搜索音乐人名"
                  className="field-input"
                />
              </div>

              <div className="filter-group">
                <label className="field-label" htmlFor="my-track-status-filter">
                  状态筛选
                </label>
                <select
                  id="my-track-status-filter"
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
                  className="field-input"
                >
                  <option value="all">全部状态</option>
                  <option value="published">已发布</option>
                  <option value="draft">草稿/下架</option>
                  <option value="blocked">平台封禁</option>
                </select>
              </div>
            </div>
          </section>

          {message && <p className="status-text">{message}</p>}

          {loading ? (
            <section className="empty-card">
              <p className="section-eyebrow">LOADING</p>
              <h2>正在加载作品列表...</h2>
            </section>
          ) : filteredTracks.length === 0 ? (
            <section className="empty-card">
              <p className="section-eyebrow">EMPTY STATE</p>
              <h2>{tracks.length === 0 ? "你还没有上传过作品" : "没有符合当前筛选条件的作品"}</h2>
              <p>
                {tracks.length === 0
                  ? "先去发布第一首歌，让你的作品进入平台列表。"
                  : "换一个关键词或筛选条件，再看看你的作品库。"}
              </p>
            </section>
          ) : (
            <section className="cards-grid">
              {filteredTracks.map((track) => {
                const isActing = actingId === track.id;
                const isEditing = editingId === track.id;
                const nextStatus: TrackStatus = track.status === "published" ? "draft" : "published";

                return (
                  <article key={track.id} className="track-card">
                    <div className="cover-shell">
                      {track.cover_url && track.status !== "blocked" ? (
                        <Image unoptimized
                          src={coverSrc(track)!}
                          alt={`${track.title} cover`}
                          width={900}
                          height={900}
                          className="cover-image"
                        />
                      ) : (
                        <CoverPlaceholder compact />
                      )}
                      <div className="cover-overlay" />
                    </div>

                    <div className="track-body">
                      <div className="track-head">
                        <StatusTag tone={track.status === "published" ? "published" : "draft"}>
                          {track.status === "published" ? "已发布" : track.status === "blocked" ? "平台封禁" : "草稿/下架"}
                        </StatusTag>
                        <StatusTag tone="muted">
                          {track.rights_confirmed ? "已确认版权" : "未确认版权"}
                        </StatusTag>
                        <span className="meta-text">#{track.id}</span>
                      </div>

                      {isEditing ? (
                        <div className="edit-form">
                          <label className="field-label">歌曲名称</label>
                          <input
                            type="text"
                            value={editForm.title}
                            onChange={(event) =>
                              setEditForm((current) => ({ ...current, title: event.target.value }))
                            }
                            className="field-input"
                          />

                          <label className="field-label">作者</label>
                          <input
                            type="text"
                            value={editForm.artist_name}
                            onChange={(event) =>
                              setEditForm((current) => ({
                                ...current,
                                artist_name: event.target.value,
                              }))
                            }
                            className="field-input"
                          />

                          <label className="field-label">简介</label>
                          <textarea
                            value={editForm.description}
                            onChange={(event) =>
                              setEditForm((current) => ({
                                ...current,
                                description: event.target.value,
                              }))
                            }
                            className="field-textarea"
                          />

                          <label className="field-label">替换封面</label>
                          <input
                            type="file"
                            accept={COVER_ACCEPT}
                            onChange={(event) => {
                              const nextCover = event.target.files?.[0] ?? null;
                              if (nextCover) {
                                const validationError = validateCoverFile(nextCover);
                                if (validationError) {
                                  setMessage(validationError);
                                  event.target.value = "";
                                  setEditForm((current) => ({ ...current, coverFile: null }));
                                  setEditCoverToCrop(null);
                                  return;
                                }
                              }

                              setMessage("");
                              setEditForm((current) => ({ ...current, coverFile: null }));
                              setEditCoverToCrop(nextCover);
                            }}
                            className="field-input field-file"
                          />
                          {editCoverToCrop && (
                            <CoverCropper
                              file={editCoverToCrop}
                              onCancel={() => {
                                setEditCoverToCrop(null);
                                setEditForm((current) => ({ ...current, coverFile: null }));
                              }}
                              onConfirm={(croppedCover) => {
                                setEditForm((current) => ({ ...current, coverFile: croppedCover }));
                                setEditCoverToCrop(null);
                                setMessage("封面裁剪已确认。");
                              }}
                            />
                          )}
                          {editForm.coverFile && !editCoverToCrop && (
                            <p className="file-note">已裁剪封面：{editForm.coverFile.name}</p>
                          )}

                          <label className="field-label">替换音频</label>
                          <input
                            type="file"
                            accept={AUDIO_ACCEPT}
                            onChange={(event) => {
                              const nextAudio = event.target.files?.[0] ?? null;
                              if (nextAudio) {
                                const validationError = validateAudioFile(nextAudio);
                                if (validationError) {
                                  setMessage(validationError);
                                  event.target.value = "";
                                  setEditForm((current) => ({ ...current, audioFile: null }));
                                  return;
                                }
                              }

                              setMessage("");
                              setEditForm((current) => ({ ...current, audioFile: nextAudio }));
                            }}
                            className="field-input field-file"
                          />
                          {editForm.audioFile && (
                            <p className="file-note">新音频：{editForm.audioFile.name}</p>
                          )}
                        </div>
                      ) : (
                        <>
                          <h2 className="track-title">{track.title}</h2>
                          <p className="track-artist">
                            作者：
                            <Link href={`/artists/${track.created_by}`} className="artist-link">
                              {track.artist_name}
                            </Link>
                          </p>
                          <p className="track-id">
                            音乐人 ID：
                            <Link href={`/artists/${track.created_by}`} className="artist-link">
                              {track.created_by}
                            </Link>
                          </p>
                          <p className="track-description">{track.description || "这首歌还没有简介。"}</p>
                        </>
                      )}

                      <div className="info-strip">
                        <span>发布时间</span>
                        <strong>{new Date(track.created_at).toLocaleString()}</strong>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="actions-stack">
                        <button
                          type="button"
                          className="primary-button"
                          onClick={() => handleSaveEdit(track)}
                          disabled={isActing}
                        >
                          {isActing ? "保存中..." : "保存修改"}
                        </button>

                        <button
                          type="button"
                          className="plain-button"
                          onClick={handleCancelEdit}
                          disabled={isActing}
                        >
                          取消编辑
                        </button>
                      </div>
                    ) : (
                      <div className="actions-cluster">
                        <div className="actions-row">
                          <button
                            type="button"
                            className="primary-button"
                            onClick={() => handleStatusChange(track.id, nextStatus)}
                            disabled={isActing || track.status === "blocked"}
                          >
                            {isActing
                              ? "处理中..."
                              : track.status === "published"
                                ? "下架作品"
                                : track.status === "blocked" ? "平台封禁中" : "重新发布"}
                          </button>

                          <button
                            type="button"
                            className="danger-button"
                            onClick={() => handleDelete(track)}
                            disabled={isActing}
                          >
                            {isActing ? "处理中..." : "删除作品"}
                          </button>
                        </div>

                        <div className="actions-row">
                          <button
                            type="button"
                            className="plain-button"
                            onClick={() => handleStartEdit(track)}
                            disabled={isActing || track.status === "blocked"}
                          >
                            编辑信息
                          </button>

                          <Link href={`/tracks/${track.id}`} className="detail-link">
                            查看详情
                          </Link>
                        </div>
                        <Link href={`/artists/${track.created_by}`} className="detail-link public-profile-link">
                          查看公开主页
                        </Link>
                      </div>
                    )}
                  </article>
                );
              })}
            </section>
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
          animation-delay: -4s;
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

        .hero-panel,
        .toolbar-card,
        .track-card,
        .empty-card {
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 251, 247, 0.84);
          box-shadow: 0 24px 60px rgba(31, 22, 18, 0.08);
          backdrop-filter: blur(18px);
        }

        .hero-panel {
          display: grid;
          grid-template-columns: minmax(0, 1.1fr) auto;
          gap: 24px;
          align-items: end;
          padding: 30px;
          border-radius: 36px;
        }

        .eyebrow,
        .section-eyebrow {
          margin: 0 0 12px;
          color: #a24e37;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        .page-title {
          margin: 0;
          color: #181511;
          font-size: clamp(40px, 6vw, 64px);
          line-height: 0.96;
          letter-spacing: -0.05em;
        }

        .page-copy {
          max-width: 760px;
          margin: 18px 0 0;
          color: #5e5851;
          line-height: 1.9;
        }

        .metrics-row {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 14px;
          margin-top: 24px;
        }

        .metric-card {
          padding: 18px;
          border-radius: 24px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.72);
        }

        .metric-label {
          display: block;
          color: #7d3d2c;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.14em;
          text-transform: uppercase;
        }

        .metric-value {
          display: block;
          margin-top: 12px;
          color: #181511;
          font-size: clamp(24px, 3vw, 34px);
          line-height: 1;
        }

        .hero-actions {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
          justify-content: flex-end;
        }

        .primary-link,
        .secondary-link,
        .primary-button,
        .danger-button,
        .plain-button,
        .detail-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 48px;
          padding: 0 18px;
          border-radius: 999px;
          text-decoration: none;
          transition: transform 180ms ease, box-shadow 180ms ease;
        }

        .primary-link:hover,
        .secondary-link:hover,
        .primary-button:hover,
        .danger-button:hover,
        .plain-button:hover,
        .detail-link:hover {
          transform: translateY(-1px);
        }

        .primary-link,
        .primary-button,
        .detail-link {
          border: none;
          color: #fff7ef;
          background: linear-gradient(135deg, #17110e 0%, #3c2920 100%);
          box-shadow: 0 14px 28px rgba(23, 17, 14, 0.16);
          cursor: pointer;
        }

        .secondary-link,
        .plain-button {
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.8);
          color: #181511;
          cursor: pointer;
        }

        .public-profile-link {
          width: 100%;
        }

        .danger-button {
          border: none;
          color: #fff7ef;
          background: linear-gradient(135deg, #962f2f 0%, #6d1f1f 100%);
          cursor: pointer;
        }

        .toolbar-card,
        .empty-card {
          padding: 24px;
          border-radius: 30px;
        }

        .toolbar-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          flex-wrap: wrap;
        }

        .toolbar-head h2,
        .empty-card h2 {
          margin: 0;
          color: #181511;
          font-size: 30px;
          letter-spacing: -0.04em;
        }

        .toolbar-note,
        .empty-card p,
        .status-text {
          margin: 0;
          color: #5e5851;
          line-height: 1.8;
        }

        .filter-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 16px;
          margin-top: 18px;
        }

        .filter-group,
        .edit-form {
          display: grid;
          gap: 8px;
        }

        .field-label {
          display: block;
          color: #433d37;
          font-size: 14px;
          font-weight: 600;
        }

        .field-input,
        .field-textarea {
          width: 100%;
          border-radius: 16px;
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.84);
          color: #181511;
          outline: none;
          transition: border-color 180ms ease, box-shadow 180ms ease;
        }

        .field-input {
          min-height: 48px;
          padding: 0 14px;
        }

        .field-file {
          padding: 12px 14px;
        }

        .field-textarea {
          min-height: 120px;
          padding: 14px;
          resize: vertical;
        }

        .file-note {
          margin: -2px 0 6px;
          color: #6e665f;
          font-size: 13px;
          line-height: 1.6;
          word-break: break-all;
        }

        .field-input:focus,
        .field-textarea:focus {
          border-color: rgba(242, 108, 79, 0.52);
          box-shadow: 0 0 0 4px rgba(242, 108, 79, 0.1);
        }

        .status-text {
          padding: 0 2px;
        }

        .cards-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
          gap: 20px;
        }

        .track-card {
          display: flex;
          flex-direction: column;
          gap: 18px;
          padding: 18px;
          border-radius: 30px;
          transition: transform 220ms ease, box-shadow 220ms ease;
        }

        .track-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 30px 60px rgba(31, 22, 18, 0.1);
        }

        .cover-shell {
          position: relative;
          overflow: hidden;
          border-radius: 22px;
          aspect-ratio: 1 / 1;
          background: #f6f7f2;
        }

        .cover-image {
          width: 100%;
          height: 100%;
          object-fit: cover;
          object-position: center;
          display: block;
        }

        .cover-overlay {
          position: absolute;
          inset: auto -12% -18% auto;
          width: 170px;
          height: 170px;
          border-radius: 999px;
          background: rgba(82, 227, 255, 0.08);
          filter: blur(42px);
          pointer-events: none;
        }

        .track-body {
          display: grid;
          gap: 12px;
        }

        .track-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .meta-text,
        .track-id,
        .track-description,
        .track-artist {
          color: #5e5851;
          line-height: 1.8;
        }

        .meta-text,
        .track-id {
          font-size: 13px;
          word-break: break-all;
        }

        .track-title {
          margin: 0;
          color: #181511;
          font-size: 30px;
          line-height: 1.04;
          letter-spacing: -0.04em;
        }

        .track-artist,
        .track-id,
        .track-description {
          margin: 0;
        }

        .artist-link {
          color: inherit;
          text-decoration: none;
        }

        .artist-link:hover {
          color: #7d3d2c;
        }

        .info-strip {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 14px;
          padding: 14px 16px;
          border-radius: 18px;
          background: rgba(255, 255, 255, 0.72);
          border: 1px solid rgba(28, 28, 28, 0.08);
        }

        .info-strip span {
          color: #6e665f;
        }

        .info-strip strong {
          color: #181511;
          text-align: right;
        }

        .actions-cluster,
        .actions-stack {
          display: grid;
          gap: 10px;
        }

        .actions-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
        }

        .empty-card p {
          margin-top: 12px;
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
        .hero-panel,
        .toolbar-card,
        .track-card,
        .empty-card {
          border-color: rgba(255, 255, 255, 0.11);
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.24);
          color: #f6fff7;
          backdrop-filter: blur(22px);
        }

        .hero-panel {
          position: relative;
          overflow: hidden;
          background:
            radial-gradient(circle at 14% 0%, rgba(82, 227, 255, 0.12), transparent 32%),
            radial-gradient(circle at 88% 14%, rgba(183, 255, 74, 0.1), transparent 28%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
        }

        .back-link {
          color: rgba(246, 255, 247, 0.72);
        }

        .eyebrow,
        .section-eyebrow,
        .metric-label {
          color: #b7ff4a;
        }

        .page-title,
        .toolbar-head h2,
        .empty-card h2,
        .metric-value,
        .track-title,
        .info-strip strong {
          color: #f6fff7;
        }

        .page-title {
          letter-spacing: 0;
          line-height: 1.02;
        }

        .page-copy,
        .toolbar-note,
        .empty-card p,
        .status-text,
        .meta-text,
        .track-id,
        .track-description,
        .track-artist,
        .info-strip span,
        .file-note {
          color: rgba(246, 255, 247, 0.62);
        }

        .metric-card,
        .field-input,
        .field-textarea,
        .info-strip,
        .plain-button,
        .secondary-link {
          border-color: rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          color: #f6fff7;
        }

        .track-card {
          background:
            radial-gradient(circle at 18% 0%, rgba(82, 227, 255, 0.08), transparent 30%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.085), rgba(255, 255, 255, 0.04)),
            rgba(5, 8, 10, 0.72);
        }

        .track-card:hover {
          border-color: rgba(82, 227, 255, 0.28);
          box-shadow: 0 34px 90px rgba(0, 0, 0, 0.34);
        }

        .field-label {
          color: rgba(246, 255, 247, 0.78);
        }

        .field-input::placeholder,
        .field-textarea::placeholder {
          color: rgba(246, 255, 247, 0.34);
        }

        .field-input:focus,
        .field-textarea:focus {
          border-color: rgba(82, 227, 255, 0.55);
          box-shadow: 0 0 0 4px rgba(82, 227, 255, 0.1);
        }

        .primary-link,
        .primary-button,
        .detail-link {
          color: #06100b;
          background: linear-gradient(135deg, #b7ff4a, #52e3ff);
          box-shadow: 0 18px 36px rgba(82, 227, 255, 0.16);
        }

        .danger-button {
          color: #ffd3d7;
          background: rgba(255, 90, 102, 0.15);
          border: 1px solid rgba(255, 90, 102, 0.24);
        }

        .cover-shell {
          background: #06090b;
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        .artist-link:hover {
          color: #52e3ff;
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

        @media (max-width: 980px) {
          .hero-panel,
          .filter-grid {
            grid-template-columns: 1fr;
          }

          .hero-actions {
            justify-content: flex-start;
          }
        }

        @media (max-width: 720px) {
          .page-shell {
            padding: 14px 14px 40px;
          }

          .hero-panel,
          .toolbar-card,
          .track-card,
          .empty-card {
            padding: 20px;
            border-radius: 24px;
          }

          .page-title {
            font-size: clamp(34px, 12vw, 52px);
          }

          .metrics-row,
          .actions-row {
            grid-template-columns: 1fr;
          }

          .info-strip {
            align-items: stretch;
            flex-direction: column;
          }

          .primary-link,
          .secondary-link,
          .primary-button,
          .danger-button,
          .plain-button,
          .detail-link {
            width: 100%;
          }
        }
      `}</style>
    </>
  );
}
