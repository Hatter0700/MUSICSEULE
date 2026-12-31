"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { ArrowLeft, Pencil } from "lucide-react";
import { useViewer } from "@/components/viewer-provider";
import { ArtistProfile } from "@/components/artist-profile";
import { ArtistEditor } from "@/components/artist-editor";
import { FollowArtist, SharePage } from "@/components/artist-actions";
import { createClient } from "@/utils/supabase/client";
import type { TrackRecord } from "@/utils/supabase/config";
import { blankPage, publicWorks, type ArtistPage } from "@/utils/artist-page";
import s from "@/components/artist.module.css";

export default function ArtistRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Space key={id} id={id} />;
}

function Space({ id }: { id: string }) {
  const viewer = useViewer();
  const owner = viewer?.id === id && viewer.role === "artist";
  const [profile,setProfile] = useState<ArtistPage | null>(null);
  const [tracks,setTracks] = useState<TrackRecord[]>([]);
  const [status,setStatus] = useState<"loading" | "error" | "legacy" | "ready">("loading");
  const [attempt,setAttempt] = useState(0);
  const [editing,setEditing] = useState(false);
  const [message,setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const client = createClient();
    void Promise.all([
      client.from("tracks").select("id,title,artist_name,description,cover_url,audio_version,status,created_at,created_by,audio_mime_type,audio_file_size,duration_ms")
        .eq("created_by",id).eq("status","published").order("created_at",{ascending:false}).order("id",{ascending:false}),
      client.from("artist_pages").select("*").eq("artist_id",id).maybeSingle(),
    ]).then(([works,page]) => {
      if (!active) return;
      if (works.error) { setStatus("error"); return; }
      setTracks(publicWorks(works.data as TrackRecord[],id));
      setProfile(page.data);
      setStatus(page.error ? "legacy" : "ready");
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [id,attempt]);

  const initial = profile ?? blankPage(id,tracks[0]?.artist_name ?? "");
  const visible = !!profile || tracks.length > 0;
  return <main className={"page-container " + s.shell}>
    <Link className={s.back} href="/"><ArrowLeft size={16} />发现音乐</Link>
    {(status === "loading" || viewer === undefined && !visible) ? <p role="status">正在打开音乐人主页…</p> :
      status === "error" || status === "legacy" && !visible ? null :
      visible || owner ? <ArtistProfile profile={initial} tracks={tracks} owner={owner}>
        {status === "ready" && (owner ?
          <button className={s.primary} onClick={() => { setMessage(""); setEditing(true); }}>
            <Pencil />{profile ? "编辑主页" : "布置主页"}
          </button> : <FollowArtist id={id} />)}
        {visible && <SharePage id={id} />}
      </ArtistProfile> : <div className={s.empty}><h1>这里暂时没有公开资料或作品</h1></div>}
    {(status === "error" || status === "legacy") && <div role="alert" className={s.notice}>
      {status === "error" ? "无法读取音乐人主页。" : "个性化资料暂时不可用。"}
      <button className={s.text} onClick={() => { setStatus("loading"); setAttempt(n => n+1); }}>重试</button>
    </div>}
    {owner && editing && <ArtistEditor original={profile} initial={initial} tracks={tracks}
      close={() => setEditing(false)} saved={next => {
        setProfile(next);
        setEditing(false);
        setMessage(next ? "主页已更新" : "已撤下公开资料");
      }} />}
    {message && owner && <div role="status" className={s.saved}>{message}
      <button type="button" onClick={() => setMessage("")}>知道了</button>
    </div>}
  </main>;
}
