import { useEffect, useRef, useState } from "react";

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
  onFocus,
}: {
  active: string[];
  animated: boolean;
  symbols: string[];
  onFocus?: (agentId: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const focus = useRef(onFocus);
  focus.current = onFocus;
  const reading = NODES[index] ?? NODES[0];

  useEffect(() => {
    if (!animated) return;
    const timer = setInterval(() => {
      setIndex((current) => {
        const next = (current + 1) % NODES.length;
        focus.current?.(NODES[next]?.id ?? "SCANNER");
        return next;
      });
    }, 2800);
    focus.current?.(NODES[0]?.id ?? "SCANNER");
    return () => clearInterval(timer);
  }, [animated]);

  return (
    <div className={`relative mx-auto h-72 w-full max-w-xl ${animated ? "" : ""}`}>
      <svg viewBox="0 0 360 260" className="h-full w-full" role="img" aria-label="Intelligence tentacles">
        <ellipse cx="180" cy="128" rx="28" ry="18" fill="#101826" stroke="#3ee0ff" />
        {NODES.map((node, i) => {
          const rad = (node.deg * Math.PI) / 180;
          const x = 180 + Math.cos(rad) * 108;
          const y = 128 + Math.sin(rad) * 78;
          const hot = node.id === reading.id || active.includes(node.id);
          const wave = animated ? 16 * Math.sin(i + index) : 0;
          return (
            <g key={node.id}>
              <path
                d={`M180 128 Q ${180 + (x - 180) * 0.45} ${128 + (y - 128) * 0.35 + wave} ${x} ${y}`}
                fill="none"
                stroke={hot ? "#3ee0ff" : "#243246"}
                strokeWidth={hot ? 2.4 : 1.2}
              />
              <circle cx={x} cy={y} r={hot ? 5 : 3.2} fill={hot ? "#3ee0ff" : "#9b6dff"} />
              <text x={x} y={y + (y > 128 ? 14 : -8)} textAnchor="middle" fill="#8ea0b8" fontSize="8" fontFamily="IBM Plex Mono, monospace">
                {node.label}
              </text>
            </g>
          );
        })}
        <text x="180" y="132" textAnchor="middle" fill="#e7eef8" fontSize="9" fontFamily="Outfit, sans-serif">
          {reading.label}
        </text>
      </svg>
      <p className="text-center font-mono text-[10px] text-muted">
        Reading {reading.label}
        {symbols[0] ? ` · ${symbols[0]}` : ""}
      </p>
    </div>
  );
}
