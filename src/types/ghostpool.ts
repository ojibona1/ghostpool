/**
 * Shared domain types and formatting helpers for the GhostPool client UI.
 */

export interface BacktestTrade {
  poolAddress: string;
  poolName: string;
  poolStatus: string;
  returnPct: number;
  pnlUsd: number;
  exitReason: string;
}

export interface BacktestResult {
  mode: "naive" | "reality";
  totalReturnPct: number;
  netPnlUsd: number;
  tradeCount: number;
  winRatePct: number;
  maxDrawdownPct: number;
  rugsHitCount: number;
  equityCurve: Array<{ timestamp: number; equityUsd: number }>;
  trades: BacktestTrade[];
}

export interface BacktestResponse {
  strategyId: string;
  datasetStats: {
    totalPools: number;
    activePools: number;
    deadOrRuggedPools: number;
  };
  ast: Record<string, unknown>;
  naive: BacktestResult;
  reality: BacktestResult;
  diagnosis: {
    summary: string;
    failurePatterns: string[];
  };
  refinedAst: Record<string, unknown>;
  tunedReality: BacktestResult;
}

export interface SavedStrategy extends BacktestResponse {
  id: string;
  prompt: string;
  watcherActive: boolean;
  createdAt: number;
}

export interface PoolItem {
  address: string;
  name: string;
  dex: string;
  initialReserveUsd: number;
  latestReserveUsd: number;
  status: "active" | "dead" | "rugged";
}

export interface DexBreakdownItem {
  dex: string;
  totalPools: number;
  active: number;
  deadOrRugged: number;
  reserveUsd: number;
}

export interface RuggedPoolItem {
  address: string;
  name: string;
  dex: string;
  status: string;
  initialReserveUsd: number;
  latestReserveUsd: number;
  diedAt: number | null;
}

export interface LiquidityEventItem {
  txHash: string;
  poolAddress: string;
  poolName: string;
  kind: "add" | "remove";
  volumeUsd: number;
  timestamp: number;
}

export interface GhostPlugin {
  id: string;
  name: string;
  description: string;
  kind: "builtin" | "http";
  pluginType: "connector" | "skill" | "connector+skill";
  enabled: boolean;
  endpointUrl: string | null;
  skillPrompt: string | null;
  toolNames: string[];
}

export interface WatcherAlert {
  id: string;
  poolName: string;
  poolAddress: string;
  reserveUsd: number;
  blinkUrl: string;
}

export interface ChartPoint {
  label: string;
  value: number;
}

export interface PoolAnalyticsCharts {
  survivalSeries: ChartPoint[];
  topPoolsSeries: ChartPoint[];
  volumeSeries: ChartPoint[];
  liquidityFlowSeries: ChartPoint[];
}

export type ActiveTab = "overview" | "ghost" | "alerts";
export type SubTab =
  | "pulse"
  | "pools"
  | "dexes"
  | "chat"
  | "history"
  | "tools"
  | "alerts";

export const DEFAULT_SUBTAB: Record<ActiveTab, SubTab> = {
  overview: "pulse",
  ghost: "chat",
  alerts: "alerts",
};

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  toolsUsed?: string[];
  result?: BacktestResponse;
  blinkAlerts?: WatcherAlert[];
  error?: string;
}

export interface ChatSession {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: number;
}

/** Formats large USD values compactly (e.g. `$1.2M`, `$45k`). */
export function formatCompactUsd(val: number): string {
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(1)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(0)}k`;
  return `$${val}`;
}

/** Maps internal Ghost agent tool identifiers to user-facing activity labels. */
export function formatToolLabel(name: string): string {
  switch (name) {
    case "query_pool_ledger":
      return "Searching Solana pool ledger";
    case "inspect_pool_history":
      return "Inspecting OHLCV & LP events";
    case "run_backtest":
      return "Running backtest simulation";
    case "deploy_blink_watcher":
      return "Preparing Jupiter Blink link";
    case "get_wallet_portfolio":
      return "Checking wallet portfolio";
    default:
      return `Running ${name}`;
  }
}
