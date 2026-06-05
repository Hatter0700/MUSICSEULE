type CoverPlaceholderProps = {
  compact?: boolean;
  label?: string;
};

export function CoverPlaceholder({
  compact = false,
  label = "MUSICSEULE",
}: CoverPlaceholderProps) {
  return (
    <div
      style={{
        position: "relative",
        display: "grid",
        placeItems: "center",
        width: "100%",
        height: "100%",
        aspectRatio: "1 / 1",
        overflow: "hidden",
        background:
          "radial-gradient(circle at 24% 18%, rgba(82,227,255,0.22), transparent 34%), radial-gradient(circle at 78% 72%, rgba(183,255,74,0.16), transparent 32%), linear-gradient(135deg, rgba(4,7,10,0.98), rgba(10,16,18,0.96))",
        color: "rgba(246,255,247,0.86)",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: "10%",
          borderRadius: compact ? 18 : 26,
          border: "1px solid rgba(255,255,255,0.12)",
          background:
            "linear-gradient(135deg, rgba(255,255,255,0.08), rgba(255,255,255,0.025))",
        }}
      />
      {Array.from({ length: 8 }).map((_, index) => (
        <span
          key={index}
          style={{
            position: "absolute",
            left: `${14 + index * 9}%`,
            bottom: "18%",
            width: compact ? 3 : 4,
            height: `${18 + ((index * 17) % 42)}%`,
            borderRadius: 999,
            background: index % 3 === 0 ? "rgba(183,255,74,0.58)" : "rgba(82,227,255,0.42)",
            boxShadow:
              index % 3 === 0
                ? "0 0 18px rgba(183,255,74,0.24)"
                : "0 0 18px rgba(82,227,255,0.2)",
          }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          width: compact ? 120 : 180,
          height: compact ? 120 : 180,
          borderRadius: 999,
          background: "rgba(255,93,177,0.12)",
          filter: "blur(34px)",
          transform: "translate(32%, 22%)",
        }}
      />
      <div style={{ position: "relative", zIndex: 1, textAlign: "center", padding: "0 18px" }}>
        <span
          style={{
            display: "block",
            fontSize: compact ? 11 : 12,
            fontWeight: 700,
            letterSpacing: compact ? "0.24em" : "0.3em",
            textTransform: "uppercase",
          }}
        >
          {label}
        </span>
        <span
          style={{
            display: "block",
            marginTop: 10,
            fontSize: compact ? 12 : 13,
            letterSpacing: "0.18em",
            textTransform: "uppercase",
            opacity: 0.72,
          }}
        >
          No Cover
        </span>
      </div>
    </div>
  );
}
