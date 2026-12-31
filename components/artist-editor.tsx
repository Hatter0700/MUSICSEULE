"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, Check, Eye, Pencil, X } from "lucide-react";
import { ArtistImage, Landscape, Portrait } from "./artist-art";
import { ArtistProfile } from "./artist-profile";
import { themes, websiteLink, type ArtistPage, type ImageKind, type Theme } from "@/utils/artist-page";
import { prepareImage, savePage, type ImageChanges } from "@/utils/artist-images";
import type { TrackRecord } from "@/utils/supabase/config";
import s from "./artist.module.css";

export function ArtistEditor({ original, initial, tracks, close, saved }: {
  original: ArtistPage | null; initial: ArtistPage; tracks: TrackRecord[];
  close: () => void; saved: (value: ArtistPage | null) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [start] = useState(initial);
  const [draft,setDraft] = useState(initial);
  const [changes,setChanges] = useState<ImageChanges>({});
  const [preview,setPreview] = useState(false);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const [confirm,setConfirm] = useState<"discard" | "remove" | null>(null);
  const dirty = draft !== start || Object.keys(changes).length > 0;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { el.close(); document.body.style.overflow = previous; };
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload",warn);
    return () => window.removeEventListener("beforeunload",warn);
  }, [dirty]);

  function exit() {
    if (busy) return;
    if (confirm) setConfirm(null);
    else if (preview) setPreview(false);
    else if (dirty) setConfirm("discard");
    else close();
  }
  async function changeImage(kind: ImageKind, file: File) {
    setBusy(true);
    setMessage("");
    try {
      const image = await prepareImage(file, kind);
      setChanges(prev => ({...prev, [kind]:image}));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "图片处理失败，请重试。");
    } finally { setBusy(false); }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (confirm === "discard") { close(); return; }
    const page = confirm === "remove" ? null : {
      ...draft, name:draft.name.trim(), city:draft.city.trim(), bio:draft.bio.trim(),
      website:draft.website.trim(), genres:draft.genres.trim(), note:draft.pinned_id ? draft.note.trim() : "",
    };
    if (page && !page.name) { setMessage("请先填写音乐人名称。"); setPreview(false); return; }
    if (page?.website && !websiteLink(page.website)) {
      setMessage("请填写以 https:// 开头且不含账号密码的完整链接。"); setPreview(false); return;
    }
    setBusy(true);
    setMessage("");
    try {
      const result = await savePage(original, page, changes);
      saved(result);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "操作失败，修改仍保留在这里。");
    } finally { setBusy(false); }
  }
  function picker(kind: ImageKind, title: string) {
    const hasImage = changes[kind] === undefined ? !!draft[kind] : !!changes[kind];
    return <div className={s.picker}>
      <label className={s.button}>
        <Camera />{title}
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void changeImage(kind,file);
        }} />
      </label>
      {hasImage && <button type="button" className={s.text} onClick={() =>
        setChanges(prev => ({ ...prev, [kind]:null }))}>移除{title}</button>}
    </div>;
  }

  return <dialog ref={dialog} className={s.dialog} aria-labelledby="editor-title" data-theme={draft.theme}
    data-preview={preview} onCancel={e => { e.preventDefault(); exit(); }}>
    <form onSubmit={submit}>
      <div className={s.toolbar}>
        <h2 id="editor-title">{confirm ? "确认操作" : preview ? "访客预览" : "编辑主页"}</h2>
        {!confirm && <button type="button" className={s.text} disabled={busy}
          onClick={() => { setPreview(!preview); setMessage(""); }}>
          {preview ? <><Pencil />继续编辑</> : <><Eye />预览</>}
        </button>}
        <button type="button" className={s.text} aria-label="关闭" disabled={busy} onClick={exit}><X /></button>
      </div>
      {confirm ? <div className={s.confirm}>
        <h3>{confirm === "discard" ? "放弃这次修改？" : "撤下公开资料？"}</h3>
        <p>{confirm === "discard" ? "未保存的文字和图片将会丢失。" :
          "这会删除你填写的主页资料、图片和自选推荐。已发布作品和关注关系会保留，主页将恢复为默认样式。"}</p>
      </div> : preview ? <div className={s.preview} key="preview">
        <div inert><ArtistProfile profile={draft} tracks={tracks} images={changes} /></div>
      </div> : <div className={s.scroller} key="edit"><fieldset className={s.form} disabled={busy}>
        <div className={s.mini}>
          <div className={s.banner}><Landscape /><ArtistImage path={draft.banner} change={changes.banner} /></div>
          <Portrait path={draft.avatar} change={changes.avatar} />
          <div className={s.pickers}>{picker("avatar","头像")}{picker("banner","背景")}</div>
        </div>
        <small>JPG、PNG 或 WebP，最大 10 MB。图片居中裁剪，背景建议使用 4:1 横图。</small>
        <div className={s.palette} role="group" aria-label="主页配色">
          {(Object.keys(themes) as Theme[]).map(theme =>
            <button key={theme} type="button" className={s.swatch} aria-pressed={draft.theme === theme}
              onClick={() => setDraft({...draft,theme})}>
              <i style={{background:themes[theme].accent}}>{draft.theme === theme && <Check size={14}/>}</i>
              {themes[theme].name}
            </button>)}
        </div>
        <div className={s.pair}>
          <label>音乐人名称<input required maxLength={50} placeholder="你的艺名或乐队名" value={draft.name}
            onChange={e => setDraft({...draft,name:e.target.value})} /></label>
          <label>城市<input maxLength={40} placeholder="可选" value={draft.city}
            onChange={e => setDraft({...draft,city:e.target.value})} /></label>
        </div>
        <label>音乐风格<input maxLength={80} placeholder="例如，独立摇滚、梦幻流行" value={draft.genres}
          onChange={e => setDraft({...draft,genres:e.target.value})} /></label>
        <label>自述<textarea rows={5} maxLength={1200} placeholder="介绍一下你自己，或讲讲最近在录的声音……" value={draft.bio}
          onChange={e => setDraft({...draft,bio:e.target.value})} /><small>{draft.bio.length} / 1200</small></label>
        <label>个人网站或社交主页<input type="url" maxLength={400} value={draft.website} placeholder="https://"
          onChange={e => setDraft({...draft,website:e.target.value})} /></label>
        {tracks.length > 0 && <label>从这首听起<select value={draft.pinned_id ?? ""} onChange={e =>
          setDraft({...draft,pinned_id:Number(e.target.value) || null,note:""})}>
          <option value="">自动展示最新作品</option>
          {tracks.map(t => <option value={t.id} key={t.id}>{t.title}</option>)}
        </select></label>}
        {draft.pinned_id && <label>推荐语<textarea value={draft.note} rows={3} maxLength={160}
          placeholder="为什么想让大家从这首开始听？" onChange={e => setDraft({...draft,note:e.target.value})} /></label>}
        {original && <button type="button" className={s.danger} onClick={() => { setMessage(""); setConfirm("remove"); }}>
          撤下公开资料
        </button>}
      </fieldset></div>}
      {message && <div className={s.notice} role="alert">{message}</div>}
      <div className={s.footer}>
        {!confirm && <small>保存后资料将公开，作品署名不变。</small>}
        <button type="button" className={s.button} disabled={busy} onClick={exit}>{confirm ? "返回" : "取消"}</button>
        <button type="submit" className={s.primary} disabled={busy}>
          {busy ? "处理中…" : confirm === "remove" ? "确认撤下" : confirm ? "放弃修改" : "保存并公开"}
        </button>
      </div>
    </form>
  </dialog>;
}
