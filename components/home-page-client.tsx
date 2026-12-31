"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, Radio, RotateCcw } from "lucide-react";
import { DiscoveryWave } from "@/components/discovery-wave";
import { TrackArtwork } from "@/components/track-artwork";
import { TrackCard } from "@/components/track-card";
import { usePlayer } from "@/components/player-provider";
import { useViewer } from "@/components/viewer-provider";
import { useImpressions } from "@/components/use-impressions";
import { createClient } from "@/utils/supabase/client";
import { readCatalog, type Song } from "@/utils/catalog";
import { coverSrc } from "@/utils/media";
import { sameTrack } from "@/utils/queue";
import { normalizeSearch, matchesTrack } from "@/utils/search";
import { loginHref } from "@/utils/navigation";
import {
  adjustWeights, explorationPositions, factors, modes, rankTracks, readWeights, tunings,
  type Tuning, type Weights,
} from "@/utils/discovery";
import styles from "./home-page.module.css";

const preference = "musicseule:tuning:v1";
const customPreference = "musicseule:weights:v1";

function ArtistMatches({ query }: { query: string }) {
  const [results, setResults] = useState<{artist_id:string; name:string; city:string}[]>([]);
  useEffect(() => {
    let active = true;
    if (query.length > 100 || query.includes("*")) return;
    const pattern = query.replace(/[\\_%]/g, "\\$&");
    void createClient().from("artist_pages").select("artist_id,name,city")
      .ilike("name","%" + pattern + "%").order("name").limit(8)
      .then(({data}) => { if (active && data) setResults(data); });
    return () => { active = false; };
  }, [query]);
  if (!results.length) return null;
  return <section className={styles.artists} aria-label="匹配音乐人">
    {results.map(item => <Link key={item.artist_id} className={styles.artistResult}
      href={"/artists/" + item.artist_id}>
      <span>音乐人</span>{item.name}{item.city && <span>{item.city}</span>}<ArrowRight size={16} />
    </Link>)}
  </section>;
}

function CustomWeights({ weights, change }: { weights: Weights; change: (next: Weights) => void }) {
  // Keep the ratios from the start of a gesture, including when the thumb reaches 100%.
  const baseline = useRef<{ index: number; weights: Weights } | null>(null);
  return (
    <div className={styles.editor} role="group" aria-label="定制推荐权重">
      {factors.map((factor, i) => (
        <label className={styles.slider} key={factor}>
          <span>{factor}</span>
          <input type="range" min="0" max="100" step="1" value={weights[i]}
            aria-label={factor} aria-valuetext={weights[i] + "%"}
            style={{ "--fill": weights[i] + "%" } as CSSProperties}
            onBlur={() => { baseline.current = null; }}
            onChange={event => {
              if (baseline.current?.index !== i) baseline.current = { index: i, weights };
              change(adjustWeights(baseline.current.weights, i, event.currentTarget.valueAsNumber));
            }} />
          <b>{weights[i]}%</b>
        </label>
      ))}
      <div className={styles.editorFooter}>
        <span>合计 {weights.reduce((a, b) => a + b, 0)}%</span>
        <button type="button" className={styles.reset} onClick={() => {
          baseline.current = null;
          change(tunings.balanced.weights);
        }}><RotateCcw size={14} />恢复综合权重</button>
      </div>
    </div>
  );
}

function TuneControls({ mode, tune, weights, change }: {
  mode: Tuning; tune: (mode: Tuning) => void; weights: Weights; change: (next: Weights) => void;
}) {
  return (
    <div className={styles.controls}>
      <div className={styles.buttons} role="group" aria-label="首页调频">
        {modes.map(value => (
          <button key={value} type="button" className={styles.preset} aria-pressed={mode === value}
            onClick={() => tune(value)}>{tunings[value].label}</button>
        ))}
      </div>
      <p aria-live="polite">{tunings[mode].hint}</p>
      {mode === "custom" && <CustomWeights weights={weights} change={change} />}
      <section className={styles.formula} aria-label={mode === "custom" ? "探索位规则" : "排序规则"}>
        {mode !== "custom" && <ul>
          {factors.map((factor, i) => (
            <li key={factor}>
              <span>{factor}</span>
              <div><i style={{ width: tunings[mode].weights[i] + "%" }} /></div>
              <b>{tunings[mode].weights[i]}%</b>
            </li>
          ))}
        </ul>}
        <p>前 20 首尽量让同一音乐人最多出现两次。第 {explorationPositions.join("、")} 位优先留给曝光较少的作品。候选中曝光相同的作品每日轮换。</p>
      </section>
    </div>
  );
}

export function HomePageClient({ initialKeyword, initialArtistId, initialCatalog }: {
  initialKeyword: string; initialArtistId: string; initialCatalog?: Promise<Song[] | null>;
}) {
  const viewer = useViewer();
  const player = usePlayer();
  const [tracks, setTracks] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [day, setDay] = useState(0);
  const [mode, setMode] = useState<Tuning>("balanced");
  const [custom, setCustom] = useState<Weights | null>(null);
  const [selection, setSelection] = useState(0);
  const keyword = normalizeSearch(initialKeyword);
  const artist = normalizeSearch(initialArtistId);
  const searching = Boolean(keyword || artist);

  useEffect(() => {
    let canceled = false;
    async function load() {
      const initial = reload === 0 ? await initialCatalog : null;
      if (canceled) return;
      const songs = initial ?? await readCatalog(createClient());
      if (canceled) return;
      setTracks(songs);
      setDay(Math.floor(Date.now() / 86400000));
      try {
        const saved = localStorage.getItem(preference);
        const weights = readWeights(localStorage.getItem(customPreference));
        setCustom(weights);
        setMode(modes.find(value => value === saved && (value !== "custom" || weights)) ?? "balanced");
      } catch { /* Use the default tuning if storage is unavailable. */ }
      setLoading(false);
    }
    void load().catch(() => {
      if (!canceled) { setError(true); setLoading(false); }
    });
    return () => { canceled = true; };
  }, [reload, initialCatalog]);

  const weights = custom ?? tunings[mode].weights;
  const ranking = mode === "custom" ? weights : mode;
  const list = useMemo(() => rankTracks(
    tracks.filter(track => matchesTrack(track, keyword, artist)), ranking, day, searching
  ), [tracks, keyword, artist, ranking, day, searching]);
  const featuredCount = Math.min(list.length, 3);
  const featured = searching ? null : list[selection] ?? list[0];
  const playing = sameTrack(featured, player.track) && player.playing;
  const incomplete = list.some(track => !track.stats);
  const creator = viewer?.role === "artist";

  useImpressions(searching ? "search" : "home", !loading && viewer !== undefined, list, featured?.id);

  function changeWeights(next: Weights) {
    setCustom(next);
    setSelection(0);
    try { localStorage.setItem(customPreference, JSON.stringify(next)); } catch { /* Current page only. */ }
  }
  function tune(value: Tuning) {
    if (value === "custom" && !custom) changeWeights(tunings[mode].weights);
    setMode(value);
    setSelection(0);
    try { localStorage.setItem(preference, value); } catch { /* Current page only. */ }
  }
  function retry() {
    setLoading(true);
    setError(false);
    setSelection(0);
    setReload(n => n + 1);
  }

  return (
    <main className={`page-container page-container-wide ${styles.shell}`}
      style={{ "--station": tunings[mode].color } as CSSProperties}>
      <div className={styles.top}>
        <h1>{searching ? "搜索结果" : "发现音乐"}</h1>
        {searching ? (
          <Link className={styles.action} href="/">清除筛选 <ArrowRight size={16} /></Link>
        ) : (
          <Link className={styles.action} href={creator ? "/my-tracks" : viewer ? "/upload" : loginHref("/upload")}>
            {creator ? "作品数据" : "发布作品"} <ArrowRight size={16} />
          </Link>
        )}
      </div>

      {searching && (
        <p className={styles.filters}>
          {keyword && <span>关键词「{initialKeyword}」</span>}
          {artist && <span>音乐人「{initialArtistId}」</span>}
        </p>
      )}

      {searching && <ArtistMatches key={artist || keyword} query={artist || keyword} />}
      {loading && !searching && (
        <div className={styles.radio} aria-hidden="true">
          <div className={styles.feature}>
            <div className={`skeleton ${styles.cover}`} />
            <div className={styles.placeholder}><i className="skeleton" /><i className="skeleton" /></div>
          </div>
          <div className={styles.controls}><div className="skeleton" style={{ height: 258, borderRadius: 12 }} /></div>
        </div>
      )}
      {!loading && featured && (
        <section className={styles.radio} aria-label="精选与调频">
          <div className={styles.feature} data-impression={featured.id}>
            <div className={styles.wave}><DiscoveryWave tuning={mode} /></div>
            <Link href={"/tracks/" + featured.id} className={styles.cover} aria-label={"查看作品 " + featured.title}>
              <TrackArtwork compact alt="" src={coverSrc(featured)} priority />
            </Link>
            <div className={styles.featureText}>
              <span className={styles.eyebrow}><Radio size={17} />今日精选 · 0{selection + 1}</span>
              <h2><Link className={styles.title} href={"/tracks/" + featured.id}>{featured.title}</Link></h2>
              <Link href={"/artists/" + featured.created_by} className={styles.artist}>{featured.artist_name}</Link>
              {featured.reason && <p className={styles.why}>{featured.reason}</p>}
              <div className={styles.transport}>
                <button className={styles.listen} onClick={() => player.playTrack(featured, list)}
                  aria-label={playing ? "暂停精选歌曲" : "播放精选歌曲"}>
                  {playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
                  {playing ? "暂停" : "播放"}
                </button>
                {featuredCount > 1 && <>
                  <button className={styles.nav} aria-label="上一首精选" onClick={() =>
                    setSelection((selection + featuredCount - 1) % featuredCount)}><ChevronLeft size={19} /></button>
                  <button className={styles.nav} aria-label="下一首精选" onClick={() =>
                    setSelection((selection + 1) % featuredCount)}><ChevronRight size={19} /></button>
                </>}
              </div>
            </div>
          </div>
          <TuneControls mode={mode} tune={tune} weights={weights} change={changeWeights} />
        </section>
      )}

      <section id="tracks" aria-label={searching ? "匹配作品" : "推荐作品"}>
        <div className={styles.heading}>
          <h2>{searching ? "匹配作品" : "推荐作品"}</h2>
          {!loading && !error && <span aria-live="polite">{list.length} 首</span>}
        </div>
        {incomplete && !loading && (
          <div className={styles.warning} role="status">
            部分作品统计暂不可用，仍可播放。<button className={styles.action} onClick={retry}>重试</button>
          </div>
        )}
        {loading ? (
          <div className={styles.grid} role="status" aria-label="正在加载作品">
            {[1,2,3,4].map(n => <div className={`skeleton ${styles.loading}`} key={n} />)}
          </div>
        ) : error ? (
          <div className={styles.empty} role="alert">
            <p>暂时无法读取作品，请检查网络连接。</p>
            <button className="btn btn-secondary" onClick={retry}>重新加载</button>
          </div>
        ) : !list.length ? (
          <div className={styles.empty}>
            <h3>{searching ? "没有找到匹配的单曲" : "还没有已发布的作品"}</h3>
            {searching ? <Link className="btn btn-ghost" href="/">查看全部作品</Link>
              : <Link className="btn btn-primary" href={viewer ? "/upload" : loginHref("/upload")}>发布第一首作品</Link>}
          </div>
        ) : (
          <div className={styles.grid}>
            {list.map((track, index) => (
              <TrackCard key={track.id} track={track} queue={list} impressionId={track.id}
                exploration={track.slot} reason={track.reason}
                artistHref={"/artists/" + track.created_by} artistName={track.artist_name}
                badges={track.stats ? [
                  { label: track.stats.average === null ? "暂无评分" : `${track.stats.average.toFixed(1)} / 10 · ${track.stats.ratings} 人评分`,
                    tone: track.stats.average === null ? "muted" : "rating" },
                  { label: `${track.stats.plays} 次播放`, tone: "muted" },
                ] : []}
                coverUrl={coverSrc(track)} description={track.description} href={"/tracks/" + track.id}
                metaLabel={new Date(track.created_at).toLocaleDateString()} revealDelayMs={Math.min(index * 30, 180)}
                title={track.title} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
