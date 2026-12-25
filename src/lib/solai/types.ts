export type Stance = "support" | "oppose" | "neutral" | "insufficient";

export type DecisionLabel =
  | "APPROVED FOR SIMULATION"
  | "WATCHLIST"
  | "REJECTED"
  | "INSUFFICIENT DATA";

export type AgentId =
  | "SCANNER"
  | "DEVELOPER_INTELLIGENCE"
  | "LIQUIDITY_INTELLIGENCE"
  | "SCAM_DETECTION"
  | "MARKET_PSYCHOLOGY"
  | "HISTORICAL_COMPARISON"
  | "RISK_INTELLIGENCE"
  | "PORTFOLIO_INTELLIGENCE"
  | "FINAL_DECISION";

export const AGENT_IDS: AgentId[] = [
  "SCANNER",
  "DEVELOPER_INTELLIGENCE",
  "LIQUIDITY_INTELLIGENCE",
  "SCAM_DETECTION",
  "MARKET_PSYCHOLOGY",
  "HISTORICAL_COMPARISON",
  "RISK_INTELLIGENCE",
  "PORTFOLIO_INTELLIGENCE",
  "FINAL_DECISION",
];

export type AgentFinding = {
  agent: AgentId;
  stance: Stance;
  confidence: number;
  findings: string[];
  evidence: string[];
  missing: string[];
  explanation: string;
};

export type MarketPacket = {
  mint: string;
  symbol: string;
  name: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24h: number | null;
  holders: number | null;
  buys24h: number | null;
  sells24h: number | null;
  marketCap: number | null;
  topHolderPct: number | null;
  devWallet: string | null;
  devBalancePct: number | null;
  devMigrations: number | null;
  devMints: number | null;
  mintAuthorityEnabled: boolean | null;
  freezeAuthorityEnabled: boolean | null;
  organicScore: number | null;
  organicLabel: string | null;
  createdAt: string | null;
  priceChange1h: number | null;
  liquidityChange24h: number | null;
  hasTwitter: boolean;
  hasWebsite: boolean;
  description: string | null;
  rugScoreNormalised: number | null;
  rugDangers: string[];
  rugWarnings: string[];
  pairAddress: string | null;
  dex: string | null;
  sources: string[];
  sourceErrors: string[];
  devHistoryNote: string | null;
};

export type SimilarToken = {
  mint: string;
  symbol: string;
  score: number;
  laterReturn: number | null;
};

export type HistoryContext = {
  sampleSize: number;
  similar: SimilarToken[];
};

export type PortfolioContext = {
  cashUsd: number;
  positionUsd: number;
  openPositions: number;
  exposureUsd: number;
  maxDrawdown: number;
  alreadyHeld: boolean;
};

export type DecisionResult = {
  decision: DecisionLabel;
  confidence: number;
  reasons: string[];
  disagreements: string[];
};

export type Settings = {
  positionUsd: number;
  autoTrade: boolean;
  feeBps: number;
  monitorSeconds: number;
  animated: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  positionUsd: 2,
  autoTrade: true,
  feeBps: 30,
  monitorSeconds: 90,
  animated: true,
};
