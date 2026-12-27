"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { loadStats } from "@/utils/load-stats";
import { summarize, type TrackStats } from "@/utils/track-stats";
import { createClient } from "@/utils/supabase/client";
import type { TrackRecord } from "@/utils/supabase/config";
import styles from "./creator-dashboard.module.css";

const metrics = [
  ["plays", "有效播放"], ["completions", "完整聆听"], ["average", "平均评分"],
  ["commenters", "参与评论"], ["collectors", "加入歌单"], ["impressions", "登录曝光"],
] as const;
type Sort = typeof metrics[number][0] | "recent" | "ratings";

function Metrics({ stats, total = false }: { stats: TrackStats; total?: boolean }) {
  return (
    <dl className={total ? styles.summary : styles.breakdown}>
      {metrics.map(([key, label]) => (
        <div key={key} data-metric={key}>
          <dt>{label}</dt>
          <dd>
            {key === "average" ? stats.average?.toFixed(1) ?? "—" : stats[key].toLocaleString("zh-CN")}
            <small>{key === "average" ? "· " + stats.ratings + " 份" :
              key === "plays" || key === "impressions" ? "次" : total ? "人次" : "人"}</small>
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function CreatorDashboard({ tracks }: { tracks: TrackRecord[] }) {
  const [rows, setRows] = useState<Map<number, TrackStats> | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [sort, setSort] = useState<Sort>("recent");
  const [expanded, setExpanded] = useState(false);
  const published = tracks.filter(track => track.status === "published");
  const ids = published.map(track => track.id).join(",");
  useEffect(() => {
    if (!ids) return;
    let canceled = false;
    const scope = ids.split(",").map(Number);
    void loadStats(createClient(), scope).then(({ stats }) => {
      if (canceled) return;
      if (scope.some(id => !stats.has(id))) setFailed(true);
      else setRows(stats);
    }).catch(() => { if (!canceled) setFailed(true); });
    return () => { canceled = true; };
  }, [ids, refresh]);

  const list = rows ? published.map(track => ({ track, stats: rows.get(track.id)! })) : [];
  if (sort !== "recent") {
    list.sort((a,b) => (b.stats[sort] ?? -1) - (a.stats[sort] ?? -1));
  }
  const loading = !!ids && !rows && !failed;
  return (
    <section className={styles.panel} aria-label="作品数据" aria-busy={loading}>
      <div className={styles.head}>
        <h2>作品数据 <span>{published.length} 首已发布</span></h2>
        {!!ids && <button className={styles.refresh} disabled={loading} onClick={() => {
          setFailed(false);
          setRows(null);
          setRefresh(n => n + 1);
        }}><RefreshCw size={15} />刷新数据</button>}
      </div>
      {!ids ? <p>发布作品后，这里会显示听众反馈。草稿和下架作品不计入汇总。</p>
        : failed ? <p role="alert">暂时无法取得完整统计，请刷新数据。下方仍可管理作品。</p>
        : loading ? <p role="status">正在读取听众反馈…</p>
        : <>
          <Metrics total stats={summarize(list.map(item => item.stats))} />
          <details className={styles.note}>
            <summary>这些数字如何计算？</summary>
            <p>汇总所有已发布作品，独立于下方管理筛选。有效播放含游客，完整聆听按听满 90% 的登录账号计算。每首歌按当前音频版本统计播放、聆听和评分，均分按评分份数加权。</p>
            <p>评论、歌单收藏和曝光按作品累计。评论只统计可见评论，评论和收藏按账号去重。登录曝光指作品卡片至少一半可见并停留一秒的有效展示，30 分钟内同一账号对同一作品只计一次。各指标排除作者自身，汇总人次按作品相加。</p>
          </details>
          <div className={styles.head}>
            <h3>单曲表现</h3>
            <select aria-label="作品数据排序" value={sort} onChange={event => setSort(event.target.value as Sort)}>
              <option value="recent">最新发布</option>
              {metrics.map(([key,label]) => <option value={key} key={key}>{label}{key === "average" ? "最高" : "最多"}</option>)}
              <option value="ratings">评分份数最多</option>
            </select>
          </div>
          <ol className={styles.list}>
            {list.slice(0, expanded ? list.length : 5).map(({ track, stats }) => (
              <li key={track.id}>
                <div className={styles.song}>
                  <Link href={"/tracks/" + track.id} className={styles.name}>{track.title}</Link>
                  <Link href={`/tracks/${track.id}#comments`} className={styles.feedback}>
                    查看评论 <ArrowUpRight size={14} />
                  </Link>
                </div>
                <Metrics stats={stats} />
              </li>
            ))}
          </ol>
          {list.length > 5 && <button className={styles.expand} onClick={() => setExpanded(!expanded)}>
            {expanded ? "收起" : `查看全部 ${list.length} 首`}
          </button>}
        </>}
    </section>
  );
}
