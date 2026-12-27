"use client";
import { loginHref } from "@/utils/navigation";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CoverCropper } from "@/components/cover-cropper";
import { getSafeUser, getViewerRole } from "@/utils/supabase/auth";
import { createClient } from "@/utils/supabase/client";
import { TRACK_ASSETS_BUCKET } from "@/utils/supabase/config";
import {
  AUDIO_ACCEPT,
  COVER_ACCEPT,
  formatFileSize,
  sanitizeFileName,
  validateAudioFile,
  validateCoverFile,
} from "@/utils/track-assets";

type GuardState = "loading" | "allowed" | "blocked" | "activate";
type FeedbackTone = "success" | "error" | "";

function getFileTypeLabel(file: File) {
  return file.type || "未知格式";
}

function FileSummary({ file, label }: { file: File | null; label: string }) {
  if (!file) {
    return <p className="file-meta muted-text">尚未选择{label}。</p>;
  }

  return (
    <div className="file-meta">
      <span>{formatFileSize(file.size)}</span>
      <span>{getFileTypeLabel(file)}</span>
    </div>
  );
}

function CoverPreview({ file }: { file: File }) {
  const previewUrl = useMemo(() => URL.createObjectURL(file), [file]);

  useEffect(() => {
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  return (
    <div className="cover-preview" aria-label="封面预览">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={previewUrl} alt="已裁剪封面预览" />
    </div>
  );
}

export default function UploadPage() {
  const router = useRouter();
  const [supabase] = useState(() => createClient());

  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [desc, setDesc] = useState("");
  const [cover, setCover] = useState<File | null>(null);
  const [coverToCrop, setCoverToCrop] = useState<File | null>(null);
  const [audio, setAudio] = useState<File | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<FeedbackTone>("");
  const [guardState, setGuardState] = useState<GuardState>("loading");
  const [guardMessage, setGuardMessage] = useState("正在检查登录状态...");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedTrackId, setUploadedTrackId] = useState<number | null>(null);

  const setFeedback = (text: string, tone: FeedbackTone) => {
    setMessage(text);
    setMessageTone(tone);
  };

  const requiredReady = Boolean(title.trim() && artist.trim() && audio);
  const canPublish = requiredReady && rightsConfirmed && !isUploading && !coverToCrop;
  const uploadStatusLabel = isUploading ? "正在上传" : uploadedTrackId ? "发布完成" : "准备发布";

  useEffect(() => {
    const checkAccess = async () => {
      const { user, error: userError } = await getSafeUser(supabase);

      if (userError) {
        setGuardState("blocked");
        setGuardMessage("暂时无法确认登录状态，请检查 Supabase 连接后刷新重试。");
        return;
      }

      if (!user) {
        setGuardState("blocked");
        setGuardMessage("你还没有登录，正在返回登录页...");
        router.replace(loginHref("/upload"));
        return;
      }

      const { role } = await getViewerRole(supabase, user);

      if (role !== "artist") {
        setGuardState("activate");
        setGuardMessage("开通后可发布和管理自己的作品，也可以继续听歌、评论和给其他音乐人评分。");
        return;
      }

      setGuardState("allowed");
    };

    void checkAccess();
  }, [router, supabase]);

  const activateArtist = async () => {
    setGuardState("loading");
    setGuardMessage("正在开通音乐人身份…");
    const { error } = await supabase.rpc("enable_artist");
    if (error) {
      setGuardState("activate");
      setGuardMessage("暂时无法开通，请稍后再试。");
      return;
    }
    setGuardState("allowed");
    window.dispatchEvent(new Event("musicseule:artist-enabled"));
  };

  const handleUpload = async () => {
    setFeedback("", "");
    setUploadedTrackId(null);

    if (!title.trim() || !artist.trim() || !audio) {
      setFeedback("请先填写歌曲名称、作者，并选择音频文件。", "error");
      return;
    }

    if (!rightsConfirmed) {
      setFeedback("请先确认你拥有该作品版权或已获得授权。", "error");
      return;
    }

    if (coverToCrop) {
      setFeedback("请先确认封面裁剪，或重新选择封面。", "error");
      return;
    }

    const audioValidationError = validateAudioFile(audio);
    if (audioValidationError) {
      setFeedback(audioValidationError, "error");
      return;
    }

    if (cover) {
      const coverValidationError = validateCoverFile(cover);
      if (coverValidationError) {
        setFeedback(coverValidationError, "error");
        return;
      }
    }

    const { user, error: userError } = await getSafeUser(supabase);

    if (userError || !user) {
      setFeedback("登录状态已失效，请重新登录。", "error");
      router.replace(loginHref("/upload"));
      return;
    }

    const { role } = await getViewerRole(supabase, user);

    if (role !== "artist") {
      setFeedback("只有音乐人才能上传作品。", "error");
      router.replace("/");
      return;
    }

    setIsUploading(true);
    const uploadedAssetPaths: string[] = [];

    const cleanupUploadedAssets = async () => {
      if (uploadedAssetPaths.length === 0) {
        return "";
      }

      const { error } = await supabase.storage
        .from(TRACK_ASSETS_BUCKET)
        .remove([...new Set(uploadedAssetPaths)]);

      return error ? `已上传文件清理失败：${error.message}` : "";
    };

    const safeAudioName = sanitizeFileName(audio.name);
    const audioPath = `audio/${user.id}/${crypto.randomUUID()}-${safeAudioName}`;

    const { error: audioUploadError } = await supabase.storage
      .from(TRACK_ASSETS_BUCKET)
      .upload(audioPath, audio, {
        cacheControl: "3600",
        contentType: audio.type || "audio/mpeg",
        upsert: false,
      });

    if (audioUploadError) {
      setIsUploading(false);
      setFeedback(`音频上传失败：${audioUploadError.message}`, "error");
      return;
    }

    uploadedAssetPaths.push(audioPath);

    let coverUrl: string | null = null;

    if (cover) {
      const safeCoverName = sanitizeFileName(cover.name);
      const coverPath = `covers/${user.id}/${crypto.randomUUID()}-${safeCoverName}`;

      const { error: coverUploadError } = await supabase.storage
        .from(TRACK_ASSETS_BUCKET)
        .upload(coverPath, cover, {
          cacheControl: "3600",
          contentType: cover.type || "image/jpeg",
          upsert: false,
      });

      if (coverUploadError) {
        const cleanupMessage = await cleanupUploadedAssets();
        setIsUploading(false);
        setFeedback(
          `封面上传失败：${coverUploadError.message}。已尝试清理此前上传的音频文件。${
            cleanupMessage ? ` ${cleanupMessage}` : ""
          }`,
          "error"
        );
        return;
      }

      uploadedAssetPaths.push(coverPath);

      coverUrl = coverPath;
    }

    const { data: insertedTrack, error: insertError } = await supabase
      .from("tracks")
      .insert({
        title: title.trim(),
        artist_name: artist.trim(),
        description: desc.trim() || null,
        cover_url: coverUrl,
        audio_url: audioPath,
        status: "published",
        created_by: user.id,
        rights_confirmed: true,
        rights_confirmed_at: new Date().toISOString(),
        audio_file_size: audio.size,
        cover_file_size: cover?.size ?? null,
        audio_mime_type: audio.type || "audio/mpeg",
        cover_mime_type: cover?.type ?? null,
      })
      .select("id")
      .single();

    if (insertError) {
      const cleanupMessage = await cleanupUploadedAssets();
      setIsUploading(false);
      setFeedback(
        `歌曲信息保存失败：${insertError.message}。已尝试清理已上传的音频和封面文件。${
          cleanupMessage ? ` ${cleanupMessage}` : ""
        }`,
        "error"
      );
      return;
    }

    setIsUploading(false);
    setTitle("");
    setArtist("");
    setDesc("");
    setCover(null);
    setCoverToCrop(null);
    setAudio(null);
    setRightsConfirmed(false);
    setUploadedTrackId(insertedTrack?.id ?? null);
    setFeedback("上传成功，这首歌已经进入平台列表。", "success");
    router.refresh();
  };

  if (guardState !== "allowed") {
    return (
      <>
        <main className="page-shell">
          <div className="ambient ambient-left" />
          <div className="ambient ambient-right" />
          <div className="grid-lines" aria-hidden="true" />

          <section className="guard-panel">
            <p className="guard-label">ARTIST ACCESS</p>
            <h1>{guardState === "activate" ? "开通音乐人身份" : "上传工作台"}</h1>
            <p>{guardMessage}</p>
            {guardState === "activate" ? (
              <button className="btn btn-primary" type="button" onClick={activateArtist}>开通并开始发布</button>
            ) : guardState === "blocked" && <Link href={loginHref("/upload")} className="back-link">返回登录页</Link>}
            <Link href="/" className="back-link">返回首页</Link>
          </section>
        </main>

        <style jsx>{`
          .page-shell {
            position: relative;
            overflow: hidden;
            min-height: 100vh;
            max-width: 1200px;
            margin: 0 auto;
            padding: 24px 20px 48px;
          }

          .ambient {
            position: absolute;
            border-radius: 999px;
            filter: blur(88px);
            opacity: 0.42;
            pointer-events: none;
          }

          .ambient-left {
            top: 40px;
            left: -80px;
            width: 260px;
            height: 260px;
            background: rgba(82, 227, 255, 0.18);
          }

          .ambient-right {
            right: -100px;
            bottom: 20px;
            width: 320px;
            height: 320px;
            background: rgba(183, 255, 74, 0.12);
          }

          .grid-lines {
            position: absolute;
            inset: 0;
            background-image:
              linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
            background-size: 64px 64px;
            mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.3), transparent 70%);
            pointer-events: none;
          }

          .guard-panel {
            position: relative;
            max-width: 560px;
            margin: 90px auto 0;
            padding: 32px;
            border-radius: 24px;
            border: 1px solid rgba(255, 255, 255, 0.11);
            background:
              radial-gradient(circle at 18% 0%, rgba(82, 227, 255, 0.12), transparent 32%),
              linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
              rgba(5, 8, 10, 0.72);
            box-shadow: 0 30px 90px rgba(0, 0, 0, 0.26);
            color: #f6fff7;
            backdrop-filter: blur(22px);
            text-align: center;
          }

          .guard-label {
            margin: 0 0 10px;
            color: #b7ff4a;
            font-size: 12px;
            font-weight: 700;
            letter-spacing: 0.16em;
            text-transform: uppercase;
          }

          .guard-panel h1 {
            margin: 0;
            color: #f6fff7;
            font-size: 38px;
            letter-spacing: -0.05em;
          }

          .guard-panel p:last-of-type {
            margin: 16px 0 0;
            color: rgba(246, 255, 247, 0.62);
            line-height: 1.8;
          }

          .back-link {
            display: inline-flex;
            margin-top: 20px;
            color: #52e3ff;
            text-decoration: none;
          }
        `}</style>
      </>
    );
  }

  return (
    <>
      <main className="page-shell">
        <div className="ambient ambient-left" />
        <div className="ambient ambient-right" />
        <div className="grid-lines" aria-hidden="true" />

        <section className="upload-grid">
          <div className="intro-panel">
            <Link href="/" className="back-link">
              返回首页
            </Link>

            <div className="intro-surface card card-padded">
              <p className="eyebrow">ARTIST STUDIO</p>
              <h1 className="page-title">
                把你的下一首歌，
                <br />
                变成正式发布。
              </h1>
              <p className="page-copy">
                上传页更像一个作品发布工作台。你可以在这里整理标题、封面、音频和简介，然后把作品直接发布到平台首页。
              </p>

              <div className="intro-metrics">
                <div className="metric-card card card-compact">
                  <span className="metric-label">发布流程</span>
                  <strong className="metric-value">Cover · Audio · Metadata</strong>
                </div>
                <div className="metric-card card card-compact">
                  <span className="metric-label">当前状态</span>
                  <strong className="metric-value">{uploadStatusLabel}</strong>
                </div>
              </div>
            </div>

            <div className="tip-list">
              <div className="tip-card card card-compact">
                <strong>封面</strong>
                <span>建议使用清晰、统一风格的正方形图片，让首页和详情页都更完整。</span>
              </div>
              <div className="tip-card card card-compact">
                <strong>音频</strong>
                <span>上传真实音频文件后，作品发布成功就会直接进入平台列表。</span>
              </div>
              <div className="tip-card card card-compact">
                <strong>简介</strong>
                <span>一句话说清作品氛围，会让用户更快理解你的声音和创作方向。</span>
              </div>
            </div>
          </div>

          <div className="form-panel card card-padded">
            <div className="form-header">
              <p className="panel-label">UPLOAD</p>
              <h2>作品信息</h2>
              <p>填写歌曲基础信息后，音频与封面会一起写入平台，作品会以已发布状态进入首页。</p>
            </div>

            <div className="field-block form-field">
              <label className="field-label form-label">歌曲名称</label>
              <input
                type="text"
                placeholder="请输入歌曲名称"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="field-input input"
                disabled={isUploading}
                required
              />
            </div>

            <div className="field-block form-field">
              <label className="field-label form-label">作者</label>
              <input
                type="text"
                placeholder="请输入作者名"
                value={artist}
                onChange={(event) => setArtist(event.target.value)}
                className="field-input input"
                disabled={isUploading}
                required
              />
            </div>

            <div className="field-block form-field">
              <label className="field-label form-label">简介</label>
              <textarea
                placeholder="请输入歌曲简介"
                value={desc}
                onChange={(event) => setDesc(event.target.value)}
                className="field-textarea textarea"
                disabled={isUploading}
              />
            </div>

            <div className="field-grid">
              <div className="upload-field">
                <label className="field-label form-label">封面图片</label>
                <label className={`file-card file-drop ${cover || coverToCrop ? "file-card-selected" : ""}`}>
                  <span className="file-title">选择封面</span>
                  <span className="file-copy">
                    {coverToCrop?.name ?? cover?.name ?? "支持 jpg、png 等常见图片格式"}
                  </span>
                  <FileSummary file={coverToCrop ?? cover} label="封面" />
                  <input
                    type="file"
                    accept={COVER_ACCEPT}
                    disabled={isUploading}
                    onChange={(event) => {
                      const nextCover = event.target.files?.[0] ?? null;
                      if (nextCover) {
                        const validationError = validateCoverFile(nextCover);
                        if (validationError) {
                          setFeedback(validationError, "error");
                          event.target.value = "";
                          setCover(null);
                          setCoverToCrop(null);
                          return;
                        }
                      }
                      setFeedback("", "");
                      setCover(null);
                      setCoverToCrop(nextCover);
                    }}
                    className="field-file"
                  />
                </label>
                {coverToCrop && (
                  <CoverCropper
                    file={coverToCrop}
                    onCancel={() => {
                      setCoverToCrop(null);
                      setCover(null);
                    }}
                    onConfirm={(croppedCover) => {
                      setCover(croppedCover);
                      setCoverToCrop(null);
                      setFeedback("封面裁剪已确认。", "success");
                    }}
                  />
                )}
                {cover && !coverToCrop && (
                  <div className="selected-cover">
                    <CoverPreview file={cover} />
                    <div>
                      <p className="file-note">已裁剪封面：{cover.name}</p>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setCover(null)}
                        disabled={isUploading}
                      >
                        移除封面
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="upload-field">
                <label className="field-label form-label">音乐文件</label>
                <label className={`file-card file-drop ${audio ? "file-card-selected" : ""}`}>
                  <span className="file-title">选择音频</span>
                  <span className="file-copy">{audio ? audio.name : "支持 mp3 等常见音频格式"}</span>
                  <FileSummary file={audio} label="音频" />
                  <input
                    type="file"
                    accept={AUDIO_ACCEPT}
                    disabled={isUploading}
                    onChange={(event) => {
                      const nextAudio = event.target.files?.[0] ?? null;
                      if (nextAudio) {
                        const validationError = validateAudioFile(nextAudio);
                        if (validationError) {
                          setFeedback(validationError, "error");
                          event.target.value = "";
                          setAudio(null);
                          return;
                        }
                      }
                      setFeedback("", "");
                      setAudio(nextAudio);
                    }}
                    className="field-file"
                  />
                </label>
              </div>
            </div>

            <div className="release-checklist card card-compact" aria-label="发布前检查">
              <div className={`check-item ${title.trim() && artist.trim() ? "check-item-ready" : ""}`}>
                <span className="check-dot" />
                <span>歌曲名称与作者</span>
              </div>
              <div className={`check-item ${audio ? "check-item-ready" : ""}`}>
                <span className="check-dot" />
                <span>音频文件</span>
              </div>
              <div className={`check-item ${coverToCrop ? "check-item-warning" : cover ? "check-item-ready" : ""}`}>
                <span className="check-dot" />
                <span>{coverToCrop ? "等待确认封面裁剪" : cover ? "封面已准备" : "封面可选"}</span>
              </div>
              <div className={`check-item ${rightsConfirmed ? "check-item-ready" : ""}`}>
                <span className="check-dot" />
                <span>版权确认</span>
              </div>
            </div>

            <label className="rights-card">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                onChange={(event) => setRightsConfirmed(event.target.checked)}
                disabled={isUploading}
              />
              <span>我确认拥有该作品版权或已获得授权，并允许平台展示和播放该作品。</span>
            </label>

            <button
              type="button"
              onClick={handleUpload}
              disabled={!canPublish}
              className="primary-button btn btn-primary"
              aria-busy={isUploading}
            >
              {isUploading ? "上传中..." : requiredReady ? "发布作品" : "继续完善后发布"}
            </button>

            {message && (
              <p
                className={`feedback ${messageTone === "error" ? "feedback-error" : "feedback-success"}`}
                aria-live="polite"
              >
                {message}
              </p>
            )}

            {uploadedTrackId && (
              <div className="success-actions">
                <Link href={`/tracks/${uploadedTrackId}`} className="success-link btn btn-primary">
                  查看作品详情
                </Link>
                <Link href="/my-tracks" className="success-link success-link-secondary btn btn-secondary">
                  去我的作品
                </Link>
                <button
                  type="button"
                  className="success-link success-link-secondary btn btn-ghost"
                  onClick={() => {
                    setUploadedTrackId(null);
                    setFeedback("", "");
                  }}
                >
                  继续上传
                </button>
              </div>
            )}
          </div>
        </section>
      </main>

      <style jsx>{`
        .page-shell {
          position: relative;
          overflow: hidden;
          min-height: 100vh;
          max-width: 1240px;
          margin: 0 auto;
          padding: 24px 20px 56px;
        }

        .ambient {
          position: absolute;
          border-radius: 999px;
          filter: blur(88px);
          opacity: 0.42;
          pointer-events: none;
          animation: drift 14s ease-in-out infinite;
        }

        .ambient-left {
          top: 40px;
          left: -80px;
          width: 260px;
          height: 260px;
          background: rgba(242, 108, 79, 0.3);
        }

        .ambient-right {
          right: -100px;
          bottom: 20px;
          width: 320px;
          height: 320px;
          background: rgba(32, 173, 181, 0.18);
          animation-delay: -4s;
        }

        .grid-lines {
          position: absolute;
          inset: 0;
          background-image:
            linear-gradient(rgba(24, 21, 17, 0.04) 1px, transparent 1px),
            linear-gradient(90deg, rgba(24, 21, 17, 0.04) 1px, transparent 1px);
          background-size: 64px 64px;
          mask-image: linear-gradient(180deg, rgba(0, 0, 0, 0.3), transparent 70%);
          pointer-events: none;
        }

        .upload-grid {
          position: relative;
          display: grid;
          grid-template-columns: 1.08fr 0.92fr;
          gap: 22px;
          align-items: stretch;
        }

        .intro-panel,
        .form-panel {
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 251, 247, 0.84);
          box-shadow: 0 24px 56px rgba(31, 22, 18, 0.08);
          border-radius: 32px;
        }

        .intro-panel {
          padding: 28px;
        }

        .intro-surface {
          padding: 12px 4px 0;
        }

        .form-panel {
          padding: 32px;
          background: linear-gradient(180deg, rgba(255, 252, 248, 0.92), rgba(255, 247, 240, 0.9));
        }

        .back-link {
          display: inline-flex;
          margin-bottom: 18px;
          color: #7d3d2c;
          text-decoration: none;
          transition: transform 180ms ease;
        }

        .back-link:hover {
          transform: translateY(-1px);
        }

        .eyebrow,
        .panel-label,
        .metric-label {
          color: #a24e37;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.16em;
          text-transform: uppercase;
        }

        .eyebrow,
        .panel-label {
          margin: 0 0 10px;
        }

        .page-title {
          margin: 0;
          color: #181511;
          font-size: clamp(40px, 6vw, 66px);
          line-height: 0.94;
          letter-spacing: -0.06em;
        }

        .page-copy,
        .form-header p {
          margin: 18px 0 0;
          color: #5e5851;
          line-height: 1.8;
          font-size: 16px;
        }

        .intro-metrics {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 14px;
          margin-top: 26px;
        }

        .metric-card {
          padding: 16px 18px;
          border-radius: 22px;
          background: linear-gradient(180deg, rgba(255, 255, 255, 0.9), rgba(247, 240, 232, 0.92));
          border: 1px solid rgba(28, 28, 28, 0.08);
        }

        .metric-value {
          display: block;
          margin-top: 10px;
          color: #181511;
          font-size: 24px;
          line-height: 1.2;
        }

        .tip-list {
          display: grid;
          gap: 14px;
          margin-top: 28px;
        }

        .tip-card {
          padding: 18px 20px;
          border-radius: 24px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          background: rgba(255, 255, 255, 0.78);
          transition: transform 180ms ease, box-shadow 180ms ease;
        }

        .tip-card:hover {
          transform: translateY(-2px);
          box-shadow: 0 18px 32px rgba(31, 22, 18, 0.08);
        }

        .tip-card strong {
          display: block;
          color: #181511;
          font-size: 20px;
        }

        .tip-card span {
          display: block;
          margin-top: 8px;
          color: #625b53;
          line-height: 1.7;
        }

        .form-header h2 {
          margin: 0;
          color: #181511;
          font-size: 34px;
          letter-spacing: -0.04em;
        }

        .field-block {
          margin-top: 18px;
        }

        .field-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 14px;
          margin-top: 18px;
        }

        .field-label {
          display: block;
          margin-bottom: 8px;
          color: #433d37;
          font-size: 14px;
          font-weight: 600;
        }

        .field-input,
        .field-textarea {
          width: 100%;
          border-radius: 18px;
          border: 1px solid rgba(28, 28, 28, 0.12);
          background: rgba(255, 255, 255, 0.88);
          color: #181511;
          outline: none;
          transition: border-color 180ms ease, box-shadow 180ms ease, transform 180ms ease;
        }

        .field-input {
          min-height: 54px;
          padding: 0 16px;
        }

        .field-textarea {
          min-height: 136px;
          padding: 14px 16px;
          resize: vertical;
        }

        .field-input:focus,
        .field-textarea:focus {
          border-color: rgba(242, 108, 79, 0.52);
          box-shadow: 0 0 0 4px rgba(242, 108, 79, 0.1);
          transform: translateY(-1px);
        }

        .upload-field {
          display: flex;
          flex-direction: column;
        }

        .file-card {
          position: relative;
          display: flex;
          flex-direction: column;
          justify-content: center;
          min-height: 152px;
          padding: 18px;
          border-radius: 22px;
          border: 1px dashed rgba(28, 28, 28, 0.14);
          background: rgba(255, 255, 255, 0.84);
          cursor: pointer;
          transition: transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease;
        }

        .file-card:hover {
          transform: translateY(-1px);
          border-color: rgba(242, 108, 79, 0.34);
          box-shadow: 0 18px 30px rgba(31, 22, 18, 0.06);
        }

        .file-card-selected {
          border-style: solid;
          border-color: rgba(31, 106, 85, 0.2);
          background: rgba(229, 241, 236, 0.74);
        }

        .file-meta {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin: 12px 0 0;
          color: rgba(67, 61, 55, 0.68);
          font-size: 12px;
        }

        .file-meta span {
          display: inline-flex;
          min-height: 26px;
          align-items: center;
          padding: 0 9px;
          border-radius: 999px;
          background: rgba(28, 28, 28, 0.06);
        }

        .selected-cover {
          display: grid;
          grid-template-columns: 72px minmax(0, 1fr);
          gap: 12px;
          align-items: center;
          margin-top: 12px;
          padding: 12px;
          border: 1px solid rgba(28, 28, 28, 0.08);
          border-radius: 18px;
          background: rgba(255, 255, 255, 0.72);
        }

        .cover-preview {
          width: 72px;
          aspect-ratio: 1 / 1;
          overflow: hidden;
          border-radius: 14px;
          background: #06090b;
        }

        .cover-preview img {
          display: block;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }

        .file-note {
          margin: 10px 0 0;
          color: rgba(50, 42, 35, 0.64);
          font-size: 13px;
          line-height: 1.6;
        }

        .file-title {
          color: #181511;
          font-size: 18px;
          font-weight: 700;
        }

        .file-copy {
          margin-top: 8px;
          color: #625b53;
          line-height: 1.6;
          word-break: break-word;
        }

        .field-file {
          position: absolute;
          inset: 0;
          opacity: 0;
          cursor: pointer;
        }

        .field-file:disabled,
        .field-input:disabled,
        .field-textarea:disabled {
          cursor: wait;
          opacity: 0.68;
        }

        .text-button {
          display: inline-flex;
          margin-top: 8px;
          padding: 0;
          border: 0;
          color: #7d3d2c;
          background: transparent;
          cursor: pointer;
          font: inherit;
          font-weight: 760;
        }

        .text-button:disabled {
          cursor: wait;
          opacity: 0.6;
        }

        .release-checklist {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
          margin-top: 18px;
          padding: 14px;
        }

        .check-item {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
          color: rgba(67, 61, 55, 0.62);
          font-size: 13px;
          line-height: 1.5;
        }

        .check-dot {
          width: 9px;
          height: 9px;
          flex: 0 0 auto;
          border-radius: 999px;
          background: rgba(67, 61, 55, 0.28);
        }

        .check-item-ready {
          color: #1f6a55;
        }

        .check-item-ready .check-dot {
          background: #1f6a55;
          box-shadow: 0 0 0 5px rgba(31, 106, 85, 0.1);
        }

        .check-item-warning {
          color: #8f5e1f;
        }

        .check-item-warning .check-dot {
          background: #d99b33;
          box-shadow: 0 0 0 5px rgba(217, 155, 51, 0.12);
        }

        .rights-card {
          display: flex;
          gap: 12px;
          align-items: flex-start;
          margin-top: 18px;
          padding: 16px;
          border-radius: 18px;
          border: 1px solid rgba(28, 28, 28, 0.1);
          background: rgba(255, 255, 255, 0.82);
          color: #433d37;
          line-height: 1.7;
          cursor: pointer;
        }

        .rights-card input {
          width: 18px;
          height: 18px;
          margin-top: 4px;
          accent-color: #a24e37;
          flex: 0 0 auto;
        }

        .primary-button {
          width: 100%;
          min-height: 54px;
          margin-top: 24px;
          border: none;
          border-radius: 999px;
          background: linear-gradient(135deg, #17110e 0%, #3c2920 100%);
          color: #fff7ef;
          cursor: pointer;
          box-shadow: 0 14px 28px rgba(23, 17, 14, 0.18);
          transition: transform 180ms ease, box-shadow 180ms ease, opacity 180ms ease;
        }

        .primary-button:hover {
          transform: translateY(-1px);
        }

        .primary-button:disabled {
          cursor: wait;
          opacity: 0.76;
        }

        .feedback {
          margin-top: 16px;
          padding: 14px 16px;
          border-radius: 18px;
          line-height: 1.7;
          border: 1px solid transparent;
        }

        .feedback-error {
          color: #b03d2f;
          background: rgba(243, 227, 222, 0.92);
          border-color: rgba(176, 61, 47, 0.12);
        }

        .feedback-success {
          color: #1f6a55;
          background: rgba(229, 241, 236, 0.96);
          border-color: rgba(31, 106, 85, 0.12);
        }

        .success-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 14px;
        }

        .success-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 44px;
          padding: 0 16px;
          border: none;
          border-radius: 999px;
          color: #fff7ef;
          background: linear-gradient(135deg, #17110e 0%, #3c2920 100%);
          text-decoration: none;
          cursor: pointer;
        }

        .success-link-secondary {
          color: #4e3229;
          background: rgba(255, 255, 255, 0.86);
          border: 1px solid rgba(28, 28, 28, 0.1);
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

        .upload-grid {
          max-width: 1240px;
          margin: 0 auto;
          grid-template-columns: minmax(0, 0.92fr) minmax(470px, 1.08fr);
        }

        .intro-panel,
        .form-panel {
          border: 1px solid rgba(255, 255, 255, 0.11);
          background:
            radial-gradient(circle at 16% 0%, rgba(82, 227, 255, 0.1), transparent 32%),
            linear-gradient(135deg, rgba(255, 255, 255, 0.095), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.72);
          box-shadow: 0 30px 90px rgba(0, 0, 0, 0.26);
          color: #f6fff7;
          backdrop-filter: blur(22px);
        }

        .intro-panel {
          position: relative;
          overflow: hidden;
        }

        .intro-panel::after {
          content: "";
          position: absolute;
          left: 18%;
          bottom: -22%;
          width: 360px;
          height: 360px;
          border-radius: 999px;
          background: rgba(255, 93, 177, 0.1);
          filter: blur(78px);
          pointer-events: none;
        }

        .form-panel {
          border-radius: 24px;
        }

        .back-link {
          color: rgba(246, 255, 247, 0.72);
        }

        .eyebrow,
        .panel-label,
        .metric-label {
          color: #b7ff4a;
        }

        .page-title,
        .form-header h2,
        .metric-value,
        .tip-card strong,
        .file-title {
          color: #f6fff7;
        }

        .page-title {
          letter-spacing: 0;
          line-height: 1.02;
        }

        .page-copy,
        .form-header p,
        .tip-card span,
        .file-copy,
        .file-note,
        .file-meta,
        .check-item,
        .rights-card {
          color: rgba(246, 255, 247, 0.62);
        }

        .metric-card,
        .tip-card,
        .field-input,
        .field-textarea,
        .file-card,
        .selected-cover,
        .release-checklist,
        .rights-card,
        .success-link-secondary {
          border-color: rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.065);
          color: #f6fff7;
        }

        .file-card-selected {
          border-color: rgba(183, 255, 74, 0.32);
          background: rgba(183, 255, 74, 0.075);
        }

        .file-meta span {
          background: rgba(255, 255, 255, 0.08);
        }

        .text-button {
          color: #52e3ff;
        }

        .check-item-ready {
          color: #d9ff9a;
        }

        .check-item-ready .check-dot {
          background: #b7ff4a;
          box-shadow: 0 0 0 5px rgba(183, 255, 74, 0.12);
        }

        .check-item-warning {
          color: #ffe2a4;
        }

        .check-item-warning .check-dot {
          background: #ffc65c;
          box-shadow: 0 0 0 5px rgba(255, 198, 92, 0.12);
        }

        .tip-card:hover,
        .file-card:hover {
          border-color: rgba(82, 227, 255, 0.34);
          box-shadow: 0 18px 42px rgba(82, 227, 255, 0.08);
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

        .rights-card input {
          accent-color: #b7ff4a;
        }

        .primary-button,
        .success-link {
          color: #06100b;
          background: linear-gradient(135deg, #b7ff4a, #52e3ff);
          box-shadow: 0 18px 36px rgba(82, 227, 255, 0.16);
        }

        .success-link-secondary {
          color: rgba(246, 255, 247, 0.78);
          box-shadow: none;
        }

        .feedback-error {
          color: #ffd3d7;
          background: rgba(255, 90, 102, 0.12);
          border-color: rgba(255, 90, 102, 0.2);
        }

        .feedback-success {
          color: #d9ff9a;
          background: rgba(183, 255, 74, 0.12);
          border-color: rgba(183, 255, 74, 0.2);
        }

        @keyframes drift {
          0%,
          100% {
            transform: translate3d(0, 0, 0);
          }
          50% {
            transform: translate3d(14px, -16px, 0);
          }
        }

        @media (max-width: 940px) {
          .upload-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 640px) {
          .page-shell {
            padding: 18px 14px 42px;
          }

          .intro-panel,
          .form-panel {
            padding: 22px;
            border-radius: 26px;
          }

          .intro-metrics,
          .field-grid,
          .release-checklist {
            grid-template-columns: 1fr;
          }

          .page-title {
            font-size: clamp(36px, 12vw, 54px);
          }

          .selected-cover {
            grid-template-columns: 58px minmax(0, 1fr);
          }

          .cover-preview {
            width: 58px;
          }
        }
      `}</style>
    </>
  );
}
