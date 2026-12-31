"use client";

import { useEffect, useId, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { imageBucket } from "@/utils/artist-images";
import styles from "./artist.module.css";

export function ArtistImage({ path, change }: { path: string | null; change?: Blob | null }) {
  const source = change === undefined ? path : change;
  const [image, setImage] = useState<{ source: string | Blob; url: string }>();
  useEffect(() => {
    if (!source) return;
    let active = true;
    let url: string | undefined;
    function show(file: Blob) {
      if (!active || !source || file.type !== "image/jpeg") return;
      url = URL.createObjectURL(file);
      setImage({ source, url });
    }
    if (typeof source === "string") {
      void createClient().storage.from(imageBucket).download(source)
        .then(({ data }) => { if (data) show(data); }).catch(() => {});
    } else show(source);
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source]);
  if (!image || image.source !== source) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={styles.photo} src={image.url} alt="" />;
}

export function Portrait({ path, change }: { path: string | null; change?: Blob | null }) {
  return (
    <div className={styles.portrait} aria-hidden="true">
      <span className={styles.disc} />
      <ArtistImage path={path} change={change} />
    </div>
  );
}

// Fixed seed keeps the hand-drawn shoreline stable across renders and changes of theme.
function noise(n: number) {
  const x = Math.sin(n * 51.31) * 10423.43;
  return x - Math.floor(x);
}

function ridge(layer: number) {
  let d = "M0 235";
  for (let x = 0; x <= 1440; x += 3) {
    const distance = Math.abs(x - 898) / 900;
    const swell = 0.75 + 0.15*Math.sin(x/69 + layer*3) + 0.1*Math.cos(x/31 + layer);
    const detail = Math.sin(x/9 + layer*25)*3 + noise(x+layer)*5;
    const y = 183 + layer*15 - (206-layer*17)*distance*swell - detail;
    d += "L" + x + " " + Math.round(y);
  }
  return d + "V235Z";
}
const ridges = [0,1,2,3].map(ridge);

export function Landscape() {
  const key = useId().replace(/[^a-z0-9]/gi,"");
  const fill = (id: string) => "url(#" + key + id + ")";
  return (
    <svg aria-hidden="true" className={styles.landscape} viewBox="0 0 1440 330" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={key+"sky"} x2="0" y2="1">
          <stop stopColor="var(--night)" />
          <stop offset=".54" stopColor="var(--haze)" />
          <stop offset="1" stopColor="var(--sun)" />
        </linearGradient>
        <linearGradient id={key+"sea"} x2="0" y2="1">
          <stop stopColor="var(--haze)" /><stop offset="1" stopColor="var(--night)" />
        </linearGradient>
        <filter id={key+"grain"}><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" stitchTiles="stitch" /></filter>
      </defs>
      <rect width="1440" height="330" fill={fill("sky")} />
      <circle cx="898" cy="136" r="87" fill="var(--sun)" opacity=".09" />
      <circle cx="898" cy="136" r="67" fill="var(--sun)" />
      <g fill="var(--sun)">
        {Array.from({length:65},(_,i) => <circle key={i} cx={noise(i)*1440} cy={noise(i+260)*130} r={noise(i+115)*1.35} opacity=".65" />)}
        {Array.from({length:26},(_,i) => <rect key={i} x={noise(i+10)*1400} y={82+noise(i)*110} width={30+noise(i+125)*240} height={noise(i+85)*2} opacity=".32" />)}
      </g>
      {ridges.map((d,i) => <path key={i} d={d} fill="var(--ink)" opacity={0.27+i*.23} />)}
      <rect y="234" width="1440" height="96" fill={fill("sea")} />
      {Array.from({length:135},(_,i) => <rect key={i} x={noise(i)*1440} y={235+noise(i+980)*96}
        width={15+noise(i+80)*175} height={noise(i+240)*2} fill="var(--ink)" opacity=".42" />)}
      {Array.from({length:42},(_,i) => <rect key={i} x={859+noise(i)*70-i} y={235+i*2.3}
        width={15+noise(i+108)*54} height={1+noise(i+90)*1.5} fill="var(--sun)" opacity={.85-i*.017} />)}
      <path d="M0 190Q130 185 274 242L554 266 440 279 690 316 756 330H0ZM1440 218L1130 258 1280 265 1030 321 990 330H1440Z" fill="var(--ink)" />
      <g stroke="var(--ink)" strokeWidth="2" fill="none">
        <path d="M682 112q9 -3 14 5q3 -10 15 -12M724 94q7 -2 11 4q4 -9 11 -9M725 123q6 -1 9 4q2 -7 10 -8" />
      </g>
      <rect width="100%" height="100%" filter={fill("grain")} opacity=".16" style={{mixBlendMode:"soft-light"}} />
    </svg>
  );
}
