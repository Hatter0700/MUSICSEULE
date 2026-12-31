"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useViewer } from "@/components/viewer-provider";
import { Portrait } from "@/components/artist-art";
import { FollowArtist } from "@/components/artist-actions";
import { createClient } from "@/utils/supabase/client";
import { loginHref } from "@/utils/navigation";
import s from "@/components/artist.module.css";

type Followed = {
  artist_id: string; name: string | null; avatar: string | null; theme: string | null;
  title: string | null; track_id: number | null; city: string | null;
};

export default function Following() {
  const viewer = useViewer();
  return <main className={"page-container " + s.shell}>
    <Link className={s.back} href="/"><ArrowLeft size={16} />发现音乐</Link>
    <h1 className={s.heading}>我的关注</h1>
    {viewer === undefined ? <p role="status">正在确认登录信息…</p> :
      viewer ? <FollowingList key={viewer.id} /> :
        <Link className={s.text} href={loginHref("/following")}>登录后查看关注的音乐人</Link>}
  </main>;
}

function FollowingList() {
  const [items,setItems] = useState<Followed[]>();
  const [failed,setFailed] = useState(false);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    void createClient().from("followed_artists").select("*").order("released_at",{ascending:false,nullsFirst:false})
      .order("followed_at",{ascending:false}).then(({data,error}) => {
        if (!active) return;
        if (error) setFailed(true);
        else setItems(data);
      });
    return () => { active = false; };
  }, [retry]);
  if (failed) return <div role="alert">暂时无法读取关注列表。
    <button className={s.text} onClick={() => { setFailed(false); setRetry(n => n+1); }}>重试</button></div>;
  if (!items) return <p role="status">正在读取关注列表…</p>;
  if (!items.length) return <div className={s.empty}>
    <p>在音乐人主页点「关注」，以后就能从这里找到他们的新作。</p>
    <Link href="/" className={s.text}>去发现音乐</Link>
  </div>;
  return <>
    <p className={s.caption}>仅自己可见 · 按最近发布排序</p>
    {items.map(artist => <article className={s.followed} key={artist.artist_id} data-theme={artist.theme ?? "tide"}>
      <Portrait path={artist.avatar} />
      <div>
        <h2><Link className={s.song} href={"/artists/" + artist.artist_id}>{artist.name ?? "暂无公开资料"}</Link></h2>
        {artist.track_id ? <Link className={s.song} href={"/tracks/" + artist.track_id}>最新作品 · {artist.title}</Link> : artist.city}
      </div>
      <FollowArtist id={artist.artist_id} onRemove={() => setItems(list => list?.filter(row => row !== artist))} />
    </article>)}
  </>;
}
