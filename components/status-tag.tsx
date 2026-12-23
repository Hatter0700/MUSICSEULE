import type { ReactNode } from "react";

type StatusTagTone = "published" | "draft" | "rating" | "muted";

export function StatusTag({
  children,
  tone,
}: {
  children: ReactNode;
  tone: StatusTagTone;
}) {
  return <span className={`status-tag status-${tone}`}>{children}</span>;
}
