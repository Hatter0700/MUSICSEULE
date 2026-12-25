"use client";

import { coverSrc } from "@/utils/media";
import Image from "next/image";
import Link from "next/link";
import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { deleteAdminTrack, updateAdminTrackStatus } from "@/app/admin/actions";
import { CoverPlaceholder } from "@/components/cover-placeholder";
import { StatusTag } from "@/components/status-tag";
import type { TrackRecord, TrackStatus } from "@/utils/supabase/config";

type AdminTrackManagerProps = {
  tracks: TrackRecord[];
  managementEnabled: boolean;
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

export function AdminTrackManager({
  tracks,
  managementEnabled,
}: AdminTrackManagerProps) {
  const [items, setItems] = useState(tracks);
  const [keyword, setKeyword] = useState("");
  const [artistKeyword, setArtistKeyword] = useState("");
  const [feedback, setFeedback] = useState("");
  const [isPending, startTransition] = useTransition();
  const deferredKeyword = useDeferredValue(keyword);
  const deferredArtistKeyword = useDeferredValue(artistKeyword);

  const filteredTracks = useMemo(() => {
    const nextKeyword = deferredKeyword.trim().toLowerCase();
    const nextArtistKeyword = deferredArtistKeyword.trim().toLowerCase();

    return items.filter((track) => {
      const matchTitle =
        nextKeyword.length === 0 || track.title.toLowerCase().includes(nextKeyword);
      const matchArtist =
        nextArtistKeyword.length === 0 ||
        track.artist_name.toLowerCase().includes(nextArtistKeyword);

      return matchTitle && matchArtist;
    });
  }, [deferredArtistKeyword, deferredKeyword, items]);

  const runStatusUpdate = (trackId: number, nextStatus: Exclude<TrackStatus, "published">) => {
    startTransition(async () => {
      setFeedback("");
      const result = await updateAdminTrackStatus(trackId, nextStatus);

      if (!result.success) {
        setFeedback(result.message);
        return;
      }

      setFeedback(result.message);
      setItems((current) =>
        current.map((track) =>
          track.id === trackId ? { ...track, status: nextStatus } : track
        )
      );
    });
  };

  const runDelete = (trackId: number) => {
    const target = items.find((track) => track.id === trackId);

    if (!target) {
      setFeedback("没有找到要删除的作品。");
      return;
    }

    const confirmed = window.confirm(
      `确认删除《${target.title}》吗？\n\n这会同时删除：\n- 作品数据库记录\n- Supabase Storage 里的音频文件\n- Supabase Storage 里的封面文件\n\n删除后不能恢复。`
    );

    if (!confirmed) {
      return;
    }

    startTransition(async () => {
      setFeedback("");
      const result = await deleteAdminTrack(trackId);

      if (!result.success) {
        setFeedback(result.message);
        return;
      }

      setItems((current) => current.filter((track) => track.id !== trackId));
    });
  };

  return (
    <section className="panel-card admin-manager-card">
      <div className="panel-head admin-manager-head">
        <div>
          <p className="panel-kicker">TRACK CONTROL</p>
          <h2>作品管理</h2>
        </div>
        <StatusTag tone="muted">{items.length} 首作品</StatusTag>
      </div>

      {!managementEnabled ? (
        <div className="admin-manager-disabled">
          <p>未启用管理密钥</p>
        </div>
      ) : (
        <>
          <div className="admin-manager-filters">
            <label className="admin-manager-field">
              <span>歌曲名搜索</span>
              <input
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
                placeholder="输入歌曲名"
              />
            </label>

            <label className="admin-manager-field">
              <span>音乐人搜索</span>
              <input
                value={artistKeyword}
                onChange={(event) => setArtistKeyword(event.target.value)}
                placeholder="输入音乐人名称"
              />
            </label>
          </div>

          {feedback ? <p className="admin-manager-feedback">{feedback}</p> : null}

          {filteredTracks.length === 0 ? (
            <div className="admin-manager-empty">
              <p>没有找到作品</p>
            </div>
          ) : (
            <div className="admin-manager-list">
              {filteredTracks.map((track) => {
                const isPublished = track.status === "published";

                return (
                  <article key={track.id} className="admin-track-row">
                    <div className="admin-track-cover">
                      {track.cover_url ? (
                        <Image unoptimized
                          src={coverSrc(track)!}
                          alt={`${track.title} cover`}
                          width={180}
                          height={180}
                        />
                      ) : (
                        <CoverPlaceholder compact label="TRACK" />
                      )}
                    </div>

                    <div className="admin-track-main">
                      <div className="admin-track-meta">
                        <div>
                          <h3>{track.title}</h3>
                          <p>{track.artist_name}</p>
                        </div>
                        <div className="admin-track-tags">
                          <StatusTag tone={isPublished ? "published" : "draft"}>
                            {isPublished ? "已发布" : track.status === "blocked" ? "平台封禁" : "草稿"}
                          </StatusTag>
                          <StatusTag tone="muted">
                            {track.rights_confirmed ? "已确认版权" : "未确认版权"}
                          </StatusTag>
                          <StatusTag tone="muted">{formatDate(track.created_at)}</StatusTag>
                        </div>
                      </div>

                      <div className="admin-track-actions">
                        <Link href={`/tracks/${track.id}`} className="admin-secondary-link">
                          查看详情
                        </Link>

                        <button
                          type="button"
                          className="admin-secondary-link"
                          disabled={isPending}
                          onClick={() =>
                            runStatusUpdate(track.id, track.status === "blocked" ? "draft" : "blocked")
                          }
                        >
                          {track.status === "blocked" ? "解封为草稿" : "封禁作品"}
                        </button>

                        <button
                          type="button"
                          className="admin-danger-button"
                          disabled={isPending}
                          onClick={() => runDelete(track.id)}
                        >
                          删除作品
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
