"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function SiteSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  return (
    <SearchForm
      key={searchParams.toString()}
      pathname={pathname}
      searchParams={searchParams}
      router={router}
    />
  );
}

function SearchForm({
  pathname,
  router,
  searchParams,
}: {
  pathname: string;
  router: ReturnType<typeof useRouter>;
  searchParams: ReturnType<typeof useSearchParams>;
}) {
  const initialKeyword = searchParams.get("keyword") ?? "";
  const initialArtistId = searchParams.get("artistId") ?? "";

  const [keyword, setKeyword] = useState(initialKeyword);
  const [artistId, setArtistId] = useState(initialArtistId);

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const params = new URLSearchParams();

    if (keyword.trim()) {
      params.set("keyword", keyword.trim());
    }

    if (artistId.trim()) {
      params.set("artistId", artistId.trim());
    }

    const query = params.toString();
    router.push(query ? `/?${query}` : "/");
  };

  const hasFilters = Boolean(searchParams.get("keyword") || searchParams.get("artistId"));

  return (
    <div className="search-shell">
      <form className="search-bar" onSubmit={handleSubmit}>
        <Link href="/" className="brand-mark" aria-label="MUSICSEULE 首页">
          <span className="brand-word">MUSIC</span>
          <span className="brand-pulse" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <span className="brand-word brand-word-muted">SEULE</span>
        </Link>

        <div className="search-group">
          <label className="search-label" htmlFor="global-keyword">
            歌曲名
          </label>
          <input
            id="global-keyword"
            type="text"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            placeholder="搜索歌曲名称"
            className="search-input"
          />
        </div>

        <div className="search-group">
          <label className="search-label" htmlFor="global-artist-id">
            音乐人 ID
          </label>
          <input
            id="global-artist-id"
            type="text"
            value={artistId}
            onChange={(event) => setArtistId(event.target.value)}
            placeholder="搜索 created_by"
            className="search-input"
          />
        </div>

        <div className="search-actions">
          <button type="submit" className="search-button">
            {pathname === "/" ? "发现" : "去发现"}
          </button>
          {hasFilters && (
            <Link href="/" className="clear-link">
              清空条件
            </Link>
          )}
        </div>
      </form>

      <style jsx>{`
        .search-shell {
          position: relative;
          z-index: 10;
          padding: 14px 24px 0;
          background:
            linear-gradient(180deg, rgba(5, 6, 8, 0.98), rgba(5, 6, 8, 0.82)),
            radial-gradient(circle at 18% 0%, rgba(82, 227, 255, 0.16), transparent 34%),
            #050608;
        }

        .search-bar {
          position: relative;
          overflow: hidden;
          max-width: 1360px;
          margin: 0 auto;
          display: grid;
          grid-template-columns: minmax(250px, 0.8fr) minmax(0, 1fr) minmax(0, 1fr) auto;
          gap: 10px;
          padding: 8px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 18px;
          background:
            linear-gradient(135deg, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.045)),
            rgba(5, 8, 10, 0.9);
          box-shadow: 0 18px 70px rgba(0, 0, 0, 0.28);
          backdrop-filter: blur(20px);
        }

        .search-bar::before {
          content: "";
          position: absolute;
          inset: 0;
          pointer-events: none;
          background:
            linear-gradient(90deg, rgba(183, 255, 74, 0.2), transparent 18%),
            linear-gradient(270deg, rgba(255, 93, 177, 0.12), transparent 22%);
          opacity: 0.72;
        }

        .search-bar > * {
          position: relative;
          z-index: 1;
        }

        .brand-mark {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          min-height: 56px;
          padding: 0 16px;
          border-radius: 14px;
          background: rgba(0, 0, 0, 0.22);
          color: #f6fff7;
          text-decoration: none;
          letter-spacing: 0;
          white-space: nowrap;
        }

        .brand-word {
          font-size: 23px;
          font-weight: 900;
          line-height: 1;
        }

        .brand-word-muted {
          color: rgba(246, 255, 247, 0.58);
        }

        .brand-pulse {
          display: inline-grid;
          grid-template-columns: repeat(3, 4px);
          align-items: end;
          gap: 3px;
          height: 22px;
          padding: 0 2px;
        }

        .brand-pulse i {
          display: block;
          width: 4px;
          border-radius: 999px;
          background: #b7ff4a;
          box-shadow: 0 0 18px rgba(183, 255, 74, 0.44);
        }

        .brand-pulse i:nth-child(1) {
          height: 11px;
        }

        .brand-pulse i:nth-child(2) {
          height: 20px;
          background: #52e3ff;
          box-shadow: 0 0 18px rgba(82, 227, 255, 0.38);
        }

        .brand-pulse i:nth-child(3) {
          height: 15px;
        }

        .search-group {
          display: grid;
          gap: 6px;
          padding: 8px 12px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.055);
          border: 1px solid rgba(255, 255, 255, 0.08);
        }

        .search-label {
          color: rgba(246, 255, 247, 0.5);
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.12em;
          text-transform: uppercase;
        }

        .search-input {
          width: 100%;
          min-height: 28px;
          padding: 0;
          border: 0;
          border-radius: 0;
          background: transparent;
          color: #f6fff7;
          outline: none;
          font-size: 15px;
          font-weight: 650;
        }

        .search-input::placeholder {
          color: rgba(246, 255, 247, 0.35);
        }

        .search-input:focus {
          box-shadow: none;
        }

        .search-group:focus-within {
          border-color: rgba(82, 227, 255, 0.48);
          background: rgba(82, 227, 255, 0.08);
          box-shadow: inset 0 0 0 1px rgba(82, 227, 255, 0.06);
        }

        .search-actions {
          display: flex;
          align-items: end;
          gap: 10px;
          flex-wrap: wrap;
        }

        .search-button,
        .clear-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 56px;
          padding: 0 20px;
          border-radius: 14px;
          text-decoration: none;
          font-weight: 800;
        }

        .search-button {
          border: none;
          cursor: pointer;
          color: #06100b;
          background: linear-gradient(135deg, #b7ff4a, #52e3ff);
          box-shadow: 0 16px 34px rgba(82, 227, 255, 0.16);
        }

        .clear-link {
          color: rgba(246, 255, 247, 0.78);
          background: rgba(255, 255, 255, 0.055);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }

        @media (max-width: 1180px) {
          .search-bar {
            grid-template-columns: 1fr 1fr;
          }
        }

        @media (max-width: 720px) {
          .search-shell {
            padding: 10px 12px 0;
          }

          .search-bar {
            grid-template-columns: 1fr;
            border-radius: 18px;
            padding: 12px;
          }

          .search-actions {
            align-items: stretch;
          }

          .search-button,
          .clear-link {
            width: 100%;
          }
        }
      `}</style>
    </div>
  );
}
