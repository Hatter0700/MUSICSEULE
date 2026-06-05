import type { ReactNode } from "react";

type StatusTagTone = "published" | "draft" | "rating" | "muted";

const toneStyles: Record<StatusTagTone, { background: string; color: string; border: string }> = {
  published: {
    background: "rgba(82, 227, 255, 0.12)",
    color: "#bdf6ff",
    border: "1px solid rgba(82, 227, 255, 0.24)",
  },
  draft: {
    background: "rgba(255, 255, 255, 0.07)",
    color: "rgba(246, 255, 247, 0.68)",
    border: "1px solid rgba(255, 255, 255, 0.12)",
  },
  rating: {
    background: "rgba(183, 255, 74, 0.14)",
    color: "#dbffa2",
    border: "1px solid rgba(183, 255, 74, 0.25)",
  },
  muted: {
    background: "rgba(255, 255, 255, 0.065)",
    color: "rgba(246, 255, 247, 0.72)",
    border: "1px solid rgba(255, 255, 255, 0.1)",
  },
};

export function StatusTag({
  children,
  tone,
}: {
  children: ReactNode;
  tone: StatusTagTone;
}) {
  const toneStyle = toneStyles[tone];

  return (
    <span
      className="status-tag"
      style={{
        display: "inline-flex",
        alignItems: "center",
        minHeight: 34,
        padding: "0 12px",
        borderRadius: 999,
        fontSize: 13,
        fontWeight: 700,
        lineHeight: 1,
        whiteSpace: "nowrap",
        letterSpacing: "0.01em",
        backdropFilter: "blur(14px)",
        ...toneStyle,
      }}
    >
      {children}
    </span>
  );
}
