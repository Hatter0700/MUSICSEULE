"use client";

import Link from "next/link";
import { ArrowUpRight, ArrowRight, CircleCheck, Globe2, MapPin, ListPlus, Play, Pause, Pin } from "lucide-react";
import { useState, type ReactNode } from "react";
import { usePlayer } from "./player-provider";
import { TrackArtwork } from "./track-artwork";
import { ArtistImage, Landscape, Portrait } from "./artist-art";
import { genreList, publicWorks, websiteLink, type ArtistPage } from "@/utils/artist-page";
import type { ImageChanges } from "@/utils/artist-images";
import type { TrackRecord } from "@/utils/supabase/config";
import { coverSrc } from "@/utils/media";
import { sameTrack } from "@/utils/queue";
import s from "./artist.module.css";

export function ArtistProfile({ profile, tracks, images, owner, children }: {
  profile: ArtistPage; tracks: TrackRecord[]; images?: ImageChanges; owner?: boolean; children?: ReactNode;
}) {
  const works = publicWorks(tracks, profile.artist_id, profile.pinned_id);
  const first = works[0];
  const picked = first && first.id === profile.pinned_id;
  const site = websiteLink(profile.website);
  const genres = genreList(profile.genres);
  const about = !!(profile.bio || site);
  return (
    <div className={s.profile} data-theme={profile.theme}>
      <div className={s.banner}>
        <Landscape />
        <ArtistImage path={profile.banner} change={images?.banner} />
      </div>
      <header className={s.identity}>
        <Portrait path={profile.avatar} change={images?.avatar} />
        <div className={s.intro}>
          <h1>{profile.name || "我的音乐人主页"}</h1>
          {(profile.city || genres.length > 0) && <div className={s.details}>
            {profile.city && <span><MapPin size={15} />{profile.city}</span>}
            {genres.map(g => <span key={g}>{g}</span>)}
          </div>}
        </div>
        <div className={s.actions}>{children}</div>
      </header>
      <div className={about ? s.columns : s.single}>
        <section className={s.music} aria-label="公开作品">
          {first ? <>
            <div className={s.sectionTitle}>
              <h2>{picked ? "从这首听起" : "最新作品"}</h2>
              {picked && <span><Pin size={14} />音乐人自选</span>}
            </div>
            <Work track={first} queue={works} featured note={picked ? profile.note : ""} />
            {works.length > 1 && <>
              <h2 className={s.subhead}>更多作品</h2>
              {works.slice(1).map(t => <Work key={t.id} track={t} queue={works} />)}
            </>}
          </> : <div className={s.empty}>
            <h2>{owner ? "从第一首作品开始" : "还没有公开作品"}</h2>
            {owner && <Link className={s.text} href="/upload">发布第一首作品 <ArrowRight size={16}/></Link>}
          </div>}
        </section>
        {about && <aside className={s.about}>
          <h2>音乐人自述</h2>
          {profile.bio && <Biography text={profile.bio} />}
          {site && <a className={s.site} href={site.href} rel="noopener noreferrer nofollow ugc" target="_blank">
            <Globe2 size={16} />{site.hostname}<ArrowUpRight size={15} />
          </a>}
        </aside>}
      </div>
    </div>
  );
}

function Biography({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const long = text.length > 72 || text.split("\n").length > 3;
  return <>
    <p className={long && !expanded ? s.folded : undefined}>{text}</p>
    {long && <button type="button" className={s.read} aria-expanded={expanded}
      onClick={() => setExpanded(!expanded)}>{expanded ? "收起自述" : "展开自述"}</button>}
  </>;
}

function Work({ track, queue, featured, note }: {
  track: TrackRecord; queue: TrackRecord[]; featured?: boolean; note?: string;
}) {
  const player = usePlayer();
  const active = sameTrack(track, player.track);
  const playing = active && player.playing;
  const queued = player.tracks.some(t => sameTrack(track, t));
  const href = "/tracks/" + track.id;
  const label = (playing ? "暂停" : "播放") + "《" + track.title + "》";
  return (
    <article className={featured ? s.featured : s.row} data-current={active}>
      <Link href={href} aria-label={"查看《" + track.title + "》"} className={s.cover}>
        <TrackArtwork compact src={coverSrc(track)} alt="" />
      </Link>
      <div className={s.workText}>
        <h3><Link className={s.song} href={href}>{track.title}</Link></h3>
        <div className={s.meta}>{track.artist_name} · <time dateTime={track.created_at}>
          {new Date(track.created_at).toLocaleDateString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"})}
        </time></div>
        {featured && (note || track.description) && <p>{note || track.description}</p>}
      </div>
      <div className={s.transport}>
        <button className={s.play} onClick={() => player.playTrack(track,queue)} aria-label={label}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          {featured && (playing ? "暂停" : "播放")}
        </button>
        <button className={s.add} disabled={queued} onClick={() => player.append(track)}
          aria-label={(queued ? "已在队列" : "加入队列") + "《" + track.title + "》"}
          title={queued ? "已在队列" : "加入队列"}>
          {queued ? <CircleCheck /> : <ListPlus />}
        </button>
      </div>
    </article>
  );
}
