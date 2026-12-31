"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Link2, Plus } from "lucide-react";
import { loginHref } from "@/utils/navigation";
import { createClient } from "@/utils/supabase/client";
import { useViewer } from "./viewer-provider";
import s from "./artist.module.css";

export function SharePage({ id }: { id: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const link = "/artists/" + id;
  useEffect(() => {
    if (state !== "copied") return;
    const timeout = setTimeout(() => setState("idle"), 2200);
    return () => clearTimeout(timeout);
  }, [state]);
  return <>
    <button className={s.button} onClick={async () => {
      try {
        await navigator.clipboard.writeText(location.origin + link);
        setState("copied");
      } catch { setState("manual"); }
    }}>
      {state === "copied" ? <><Check />已复制</> : <><Link2 />分享主页</>}
    </button>
    {state === "manual" && <input className={s.copy} aria-label="复制主页链接" readOnly
      value={location.origin + link} onFocus={e => e.target.select()} />}
  </>;
}

export function FollowArtist({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const viewer = useViewer();
  if (viewer === undefined || viewer?.id === id) return null;
  if (!viewer) return <Link className={s.primary} href={loginHref("/artists/" + id)}><Plus />关注</Link>;
  return <FollowButton key={viewer.id + id} artist={id} listener={viewer.id} onRemove={onRemove} />;
}

function FollowButton({ artist, listener, onRemove }: {
  artist: string; listener: string; onRemove?: () => void;
}) {
  const [following, setFollowing] = useState<boolean | null>(onRemove ? true : null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const from = () => createClient().from("artist_follows");
  useEffect(() => {
    if (onRemove) return;
    let active = true;
    void from().select("artist_id").eq("artist_id", artist).eq("listener_id",listener).maybeSingle()
      .then(({data,error}) => {
        if (!active) return;
        setError(!!error);
        if (!error) setFollowing(!!data);
      });
    return () => { active = false; };
  }, [artist,listener,retry,onRemove]);
  async function toggle() {
    if (following === null) {
      setError(false);
      setRetry(n => n + 1);
      return;
    }
    setBusy(true);
    const result = following
      ? await from().delete().eq("artist_id", artist).eq("listener_id",listener)
      : await from().insert({artist_id:artist,listener_id:listener});
    setBusy(false);
    if (result.error && result.error.code !== "23505") { setError(true); return; }
    setError(false);
    setFollowing(!following);
    if (following) onRemove?.();
  }
  return <>
    <button className={following ? s.button : s.primary} disabled={busy || (following === null && !error)}
      aria-pressed={following ?? undefined} title={following ? "取消关注" : "关注音乐人"} onClick={toggle}>
      {following ? <Check /> : <Plus />}{following ? "已关注" : following === null && error ? "重试" : "关注"}
    </button>
    {error && <span role="alert" className={s.error}>关注状态未更新，请重试。</span>}
  </>;
}
