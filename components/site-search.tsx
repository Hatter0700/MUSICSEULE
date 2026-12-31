"use client";
import { loginHref } from "@/utils/navigation";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AudioLines, ContactRound, Heart, ListMusic, LogOut, Search, Shield, SlidersHorizontal, Upload, X } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { useViewer } from "@/components/viewer-provider";
import styles from "./site-search.module.css";

export function SiteSearch() {
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <Header
      key={pathname + "?" + params.toString()}
      path={pathname + "?" + params.toString()}
      keyword={params.get("keyword") ?? ""}
      artistId={params.get("artistId") ?? ""}
    />
  );
}

function Header({ path, keyword, artistId }: { path: string; keyword: string; artistId: string }) {
  const router = useRouter();
  const viewer = useViewer();
  const [title, setTitle] = useState(keyword);
  const [artist, setArtist] = useState(artistId);
  const [panel, setPanel] = useState<"account" | "search" | "filter" | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState(false);
  const header = useRef<HTMLElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const filterButton = useRef<HTMLButtonElement>(null);
  const titleInput = useRef<HTMLInputElement>(null);
  const artistInput = useRef<HTMLInputElement>(null);
  const searching = panel === "search" || panel === "filter";
  const isArtist = viewer?.role === "artist";

  useEffect(() => {
    if (!panel) return;
    if (panel === "search") titleInput.current?.focus();
    if (panel === "filter") artistInput.current?.focus();

    function dismiss(event: Event) {
      if (!header.current?.contains(event.target as Node)) setPanel(null);
    }

    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (panel === "filter") {
        setPanel("search");
        filterButton.current?.focus();
      } else {
        setPanel(null);
        (panel === "account" ? accountButton : searchButton).current?.focus();
      }
    }

    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [panel]);

  function search(nextTitle: string, nextArtist: string) {
    const params = new URLSearchParams();
    if (nextTitle.trim()) params.set("keyword", nextTitle.trim());
    if (nextArtist.trim()) params.set("artistId", nextArtist.trim());
    setPanel(null);
    router.push(params.size ? "/?" + params.toString() : "/");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    search(title, artist);
  }

  async function signOut() {
    setSigningOut(true);
    setLogoutError(false);
    try {
      const { error } = await createClient().auth.signOut();
      if (error) throw error;
      setPanel(null);
      router.replace("/");
      router.refresh();
    } catch {
      setLogoutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <header className={styles.header} ref={header}>
      <nav className={styles.bar} aria-label="主导航" onClick={(event) => {
        if ((event.target as Element).closest("a")) setPanel(null);
      }}>
        <div className={styles.brandGroup}>
          <Link className={styles.brand} href="/" aria-label="MUSICSEULE 首页">
            <span className="brand-strokes" aria-hidden="true" />
            MUSICSEULE
          </Link>
          <Link className={styles.beta} href="/beta" aria-label="内测反馈与使用规则" title="内测反馈与使用规则">内测<span>反馈</span></Link>
        </div>
        <button type="button" ref={searchButton} aria-label="搜索歌曲或音乐人" aria-expanded={searching}
          aria-controls="site-search" className={styles.mobileSearch} data-active={!!(keyword || artistId)}
          onClick={() => setPanel(searching ? null : "search")}>
          {searching ? <X /> : <Search />}
        </button>
        <form id="site-search" role="search" onSubmit={submit} className={styles.search}
          data-open={searching} onFocus={() => { if (panel === "account") setPanel(null); }}>
          <div className={styles.field}>
            <button type="submit" aria-label="提交搜索" title="搜索" className={styles.icon}><Search /></button>
            <input id="global-keyword" aria-label="关键词" placeholder="搜索歌曲或音乐人" ref={titleInput}
              value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
            {(title || keyword) && (
              <button type="button" className={styles.icon} aria-label="清除关键词" title="清除关键词"
                onClick={() => {
                  setTitle("");
                  if (keyword) search("", artistId);
                  else titleInput.current?.focus();
                }}><X size={16} /></button>
            )}
            <button type="button" className={styles.icon} ref={filterButton}
              aria-label="按音乐人名 筛选" title="按音乐人名 筛选" aria-expanded={panel === "filter"}
              aria-controls="artist-filter" data-active={!!artist.trim()}
              onClick={() => setPanel(panel === "filter" ? "search" : "filter")}>
              <SlidersHorizontal />
            </button>
          </div>
          <div id="artist-filter" className={styles.filter} hidden={panel !== "filter"}>
            <label htmlFor="global-artist-id">音乐人名</label>
            <div className={styles.field}>
              <input id="global-artist-id" placeholder="输入音乐人名" autoComplete="off"
                ref={artistInput} value={artist} onChange={(e) => setArtist(e.target.value)} />
              {(artist || artistId) && (
                <button type="button" className={styles.icon} aria-label="清除音乐人名" title="清除音乐人名"
                  onClick={() => {
                    setArtist("");
                    if (artistId) search(keyword, "");
                    else artistInput.current?.focus();
                  }}><X size={16} /></button>
              )}
            </div>
            <div className={styles.actions}>
              <button type="button" className="btn btn-ghost" onClick={() => {
                setTitle("");
                setArtist("");
                search("", "");
              }}>清空条件</button>
              <button type="submit" className="btn btn-primary">搜索</button>
            </div>
          </div>
        </form>
        {viewer === undefined ? (
          <span className={styles.loading} aria-label="正在检查登录状态" role="status" />
        ) : viewer ? (
          <div className={styles.account}>
            <Link href="/playlists" className="btn btn-secondary">我的歌单</Link>
            {isArtist && <Link href="/upload" className="btn btn-primary"><Upload />上传音乐</Link>}
            <button className={styles.avatar} ref={accountButton} aria-label="账户菜单"
              aria-expanded={panel === "account"} aria-controls="account-links" type="button"
              onClick={() => setPanel(panel === "account" ? null : "account")}>
              {Array.from(viewer.name)[0].toUpperCase()}
              {viewer.avatar && (
                <span style={{ backgroundImage: "url(" + JSON.stringify(viewer.avatar) + ")" }} />
              )}
            </button>
            <div className={styles.menu} id="account-links" hidden={panel !== "account"}>
              <strong>{viewer.name}</strong>
              <small>{isArtist ? "音乐人" : "听众"}{viewer.isAdmin && " · 管理员"}</small>
              <Link href="/playlists" className={styles.mobileLink}><ListMusic />我的歌单</Link>
              <Link href="/following" className={styles.menuLink}><Heart />我的关注</Link>
              {!isArtist && <Link href="/upload" className={styles.menuLink}><Upload />开通音乐人</Link>}
              {isArtist && (
                <>
                  <Link href="/upload" className={styles.mobileLink}><Upload />上传音乐</Link>
                  <Link href={"/artists/" + viewer.id} className={styles.menuLink}><ContactRound />我的主页</Link>
                  <Link href="/my-tracks" className={styles.menuLink}><AudioLines />我的作品</Link>
                </>
              )}
              {viewer.isAdmin && <Link href="/admin" className={styles.menuLink}><Shield />后台入口</Link>}
              <Link href="/beta" className={styles.menuLink}>内测反馈与投诉</Link>
              <button className={styles.menuLink} type="button" onClick={signOut} disabled={signingOut}>
                <LogOut />{signingOut ? "正在退出…" : "退出登录"}
              </button>
              {logoutError && <p role="alert" className="feedback feedback-error">退出失败，请重试。</p>}
            </div>
          </div>
        ) : (
          <Link href={loginHref(path)} className={styles.login + " btn btn-primary"}>登录<span> / 注册</span></Link>
        )}
      </nav>
    </header>
  );
}
