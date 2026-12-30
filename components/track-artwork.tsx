"use client";

import Image from "next/image";
import { useState } from "react";
import { CoverPlaceholder } from "@/components/cover-placeholder";

type TrackArtworkProps = {
  alt: string;
  className?: string;
  compact?: boolean;
  height?: number;
  label?: string;
  priority?: boolean;
  sizes?: string;
  src?: string | null;
  width?: number;
};

export function TrackArtwork({
  alt,
  className = "",
  compact = false,
  height = 900,
  label = "MUSICSEULE",
  priority = false,
  sizes,
  src,
  width = 900,
}: TrackArtworkProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const safeSrc = src?.trim() || null;

  if (!safeSrc || failedSrc === safeSrc) {
    return <CoverPlaceholder compact={compact} label={label} />;
  }

  return (
    <Image unoptimized
      src={safeSrc}
      alt={alt}
      width={width}
      height={height}
      className={className}
      sizes={sizes}
      priority={priority}
      onError={() => setFailedSrc(safeSrc)}
    />
  );
}
