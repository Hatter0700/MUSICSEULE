type CoverPlaceholderProps = {
  compact?: boolean;
  label?: string;
};

export function CoverPlaceholder({
  compact = false,
  label = "MUSICSEULE",
}: CoverPlaceholderProps) {
  return (
    <div className={`artwork-placeholder${compact ? " compact" : ""}`} aria-label="暂无封面">
      <span className="brand-strokes" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
