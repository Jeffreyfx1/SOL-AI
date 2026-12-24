const NODES: { id: string; label: string; deg: number }[] = [
  { id: "SCANNER", label: "Scanner", deg: -70 },
  { id: "DEVELOPER_INTELLIGENCE", label: "Developer", deg: -30 },
  { id: "LIQUIDITY_INTELLIGENCE", label: "Liquidity", deg: 10 },
  { id: "SCAM_DETECTION", label: "Scam", deg: 50 },
  { id: "MARKET_PSYCHOLOGY", label: "Psychology", deg: 90 },
  { id: "HISTORICAL_COMPARISON", label: "History", deg: 130 },
  { id: "RISK_INTELLIGENCE", label: "Risk", deg: 170 },
  { id: "PORTFOLIO_INTELLIGENCE", label: "Portfolio", deg: 210 },
  { id: "FINAL_DECISION", label: "Decision", deg: 250 },
];

export function Spider({
  active,
  animated,
  symbols,
}: {
  active: string[];
  animated: boolean;
  symbols: string[];
}) {
  return (
    <div className={`spider relative mx-auto h-64 w-full max-w-xl ${animated ? "" : "is-still"}`}>
      <svg viewBox="0 0 360 250" className="h-full w-full" role="img" aria-label="Intelligence spider">
        <circle cx="180" cy="118" r="86" fill="none" stroke="#243246" />
        {NODES.map((node) => {
          const rad = (node.deg * Math.PI) / 180;
          const x = 180 + Math.cos(rad) * 86;
          const y = 118 + Math.sin(rad) * 70;
          const hot = active.includes(node.id);
          return (
            <g key={node.id}>
              <line x1="180" y1="118" x2={x} y2={y} stroke={hot ? "#3ee0ff" : "#243246"} strokeWidth="1" />
              <circle cx={x} cy={y} r={hot ? 5 : 3.5} fill={hot ? "#3ee0ff" : "#9b6dff"} />
              <text
                x={x}
                y={y + (y > 118 ? 14 : -8)}
                textAnchor="middle"
                fill="#8ea0b8"
                fontSize="8"
                fontFamily="IBM Plex Mono, monospace"
              >
                {node.label}
              </text>
            </g>
          );
        })}
        <g className={animated ? "spider-leg" : undefined}>
          {[-40, -18, 16, 36].map((angle) => (
            <path
              key={`l${angle}`}
              d={`M158 114 Q ${118 + angle} ${72 + angle} ${96 + angle} ${58}`}
              fill="none"
              stroke="#3ee0ff"
              strokeWidth="1.4"
            />
          ))}
          {[-34, -10, 18, 38].map((angle) => (
            <path
              key={`r${angle}`}
              d={`M202 114 Q ${236 + angle} ${76} ${258 + angle} ${62}`}
              fill="none"
              stroke="#9b6dff"
              strokeWidth="1.4"
            />
          ))}
        </g>
        <ellipse cx="180" cy="124" rx="28" ry="18" fill="#101826" stroke="#3ee0ff" />
        <circle cx="180" cy="102" r="12" fill="#172232" stroke="#9b6dff" />
        <circle cx="176" cy="100" r="1.6" fill="#3ee0ff" />
        <circle cx="184" cy="100" r="1.6" fill="#3ee0ff" />
      </svg>
      {animated && symbols.length > 0 ? (
        <div className="orbit pointer-events-none absolute inset-8">
          {symbols.slice(0, 4).map((symbol, index) => (
            <span
              key={symbol + index}
              className="absolute font-mono text-[10px] text-cyan"
              style={{ top: `${12 + index * 20}%`, left: index % 2 ? "4%" : "76%" }}
            >
              {symbol}
            </span>
          ))}
        </div>
      ) : null}
      <p className="text-center font-mono text-[11px] text-muted">
        {active.length
          ? `Working: ${active.map((name) => name.replaceAll("_", " ")).join(", ")}`
          : "Spider rests until a discovery cycle or a model request is actually running"}
      </p>
    </div>
  );
}
