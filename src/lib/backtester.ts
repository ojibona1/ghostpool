import type { CandleRow, LiquidityEventRow, PoolRow } from "@/db/schema";
import type { StrategyAST } from "./strategy-schema";

export type ExitReason = "TAKE_PROFIT" | "STOP_LOSS" | "TIME_EXIT" | "RUG_EXIT";

export interface SimulatedTrade {
  poolAddress: string;
  poolName: string;
  poolStatus: "active" | "dead" | "rugged";
  entryTimestamp: number;
  exitTimestamp: number;
  entryPrice: number;
  exitPrice: number;
  pnlUsd: number;
  returnPct: number;
  exitReason: ExitReason;
}

export interface EquityPoint {
  timestamp: number;
  equityUsd: number;
}

export interface BacktestResult {
  mode: "naive" | "reality";
  totalReturnPct: number;
  netPnlUsd: number;
  tradeCount: number;
  winRatePct: number;
  maxDrawdownPct: number;
  rugsHitCount: number;
  equityCurve: EquityPoint[];
  trades: SimulatedTrade[];
}

export interface PoolDatasetItem {
  pool: PoolRow;
  candles: CandleRow[];
  liquidityEvents: LiquidityEventRow[];
}

/**
 * Estimates point-in-time reserve at timestamp `ts` using initialReserveUsd
 * and cumulative liquidity add/remove events up to `ts`.
 */
export function estimateReserveAt(
  initialReserveUsd: number,
  events: LiquidityEventRow[],
  ts: number
): number {
  let reserve = initialReserveUsd;
  for (const ev of events) {
    if (ev.timestamp > ts) break;
    reserve += ev.kind === "add" ? ev.volumeUsd : -ev.volumeUsd;
  }
  return Math.max(0, reserve);
}

/**
 * Simulates a single pool against StrategyAST. Returns at most one trade per pool
 * for clean, non-overlapping evaluation.
 */
export function simulatePool(
  item: PoolDatasetItem,
  ast: StrategyAST,
  ignoreRugEvents: boolean
): SimulatedTrade | null {
  const { pool, candles, liquidityEvents } = item;
  if (candles.length < 2) return null;

  const sortedCandles = [...candles].sort((a, b) => a.timestamp - b.timestamp);
  const sortedEvents = [...liquidityEvents].sort((a, b) => a.timestamp - b.timestamp);
  const slippageFactor = ast.slippageBps / 10_000;

  let rolling24hVol = 0;
  let rolling24hHigh = 0;

  for (let i = 0; i < sortedCandles.length - 1; i++) {
    const c = sortedCandles[i];
    const windowStart = c.timestamp - 86_400;

    // Rolling 24h volume and high
    rolling24hVol = 0;
    rolling24hHigh = c.high;
    for (let j = i; j >= 0 && sortedCandles[j].timestamp >= windowStart; j--) {
      rolling24hVol += sortedCandles[j].volumeUsd;
      if (sortedCandles[j].high > rolling24hHigh) rolling24hHigh = sortedCandles[j].high;
    }

    const poolAgeHours = (c.timestamp - pool.poolCreatedAt) / 3600;
    if (poolAgeHours < ast.entry.minPoolAgeHours) continue;
    if (ast.entry.maxPoolAgeHours !== undefined && poolAgeHours > ast.entry.maxPoolAgeHours) continue;

    const reserveAtT = estimateReserveAt(pool.initialReserveUsd, sortedEvents, c.timestamp);
    if (reserveAtT < ast.entry.minReserveUsd) continue;

    const volToReserve = reserveAtT > 0 ? rolling24hVol / reserveAtT : 0;
    if (volToReserve < ast.entry.minVolumeToReserveRatio) continue;

    if (ast.entry.dipPercent24h !== undefined && rolling24hHigh > 0) {
      const dipPct = ((rolling24hHigh - c.close) / rolling24hHigh) * 100;
      if (dipPct < ast.entry.dipPercent24h) continue;
    }

    if (ast.entry.requireNoMajorLpRemoval) {
      const hadMajorRemoval = sortedEvents.some(
        (ev) =>
          ev.timestamp <= c.timestamp &&
          ev.kind === "remove" &&
          ev.volumeUsd >= Math.max(pool.initialReserveUsd * 0.3, 5_000)
      );
      if (hadMajorRemoval) continue;
    }

    // Entry triggered on candle i close
    const entryPrice = c.close * (1 + slippageFactor);
    if (entryPrice <= 0) return null;

    const tpPrice = entryPrice * (1 + ast.exit.takeProfitPct / 100);
    const slPrice = entryPrice * (1 - ast.exit.stopLossPct / 100);

    for (let k = i + 1; k < sortedCandles.length; k++) {
      const next = sortedCandles[k];
      const prevTs = sortedCandles[k - 1].timestamp;

      // In Reality mode, check for LP rug events between prevTs and next.timestamp
      if (!ignoreRugEvents) {
        const reserveBefore = estimateReserveAt(pool.initialReserveUsd, sortedEvents, prevTs);
        const rugEvent = sortedEvents.find(
          (ev) =>
            ev.timestamp > prevTs &&
            ev.timestamp <= next.timestamp &&
            ev.kind === "remove" &&
            reserveBefore > 0 &&
            ev.volumeUsd >= reserveBefore * 0.8
        );
        const reserveAfter = estimateReserveAt(pool.initialReserveUsd, sortedEvents, next.timestamp);
        if (rugEvent || (reserveBefore >= 2_000 && reserveAfter < 1_000)) {
          const returnPct = -95;
          const pnlUsd = ast.positionSizeUsd * (returnPct / 100);
          return {
            poolAddress: pool.address,
            poolName: pool.name,
            poolStatus: pool.status,
            entryTimestamp: c.timestamp,
            exitTimestamp: rugEvent?.timestamp ?? next.timestamp,
            entryPrice,
            exitPrice: entryPrice * 0.05,
            pnlUsd,
            returnPct,
            exitReason: "RUG_EXIT",
          };
        }
      }

      if (next.low <= slPrice) {
        const exitPrice = slPrice * (1 - slippageFactor);
        const returnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
        return {
          poolAddress: pool.address,
          poolName: pool.name,
          poolStatus: pool.status,
          entryTimestamp: c.timestamp,
          exitTimestamp: next.timestamp,
          entryPrice,
          exitPrice,
          pnlUsd: ast.positionSizeUsd * (returnPct / 100),
          returnPct,
          exitReason: "STOP_LOSS",
        };
      }

      if (next.high >= tpPrice) {
        const exitPrice = tpPrice * (1 - slippageFactor);
        const returnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
        return {
          poolAddress: pool.address,
          poolName: pool.name,
          poolStatus: pool.status,
          entryTimestamp: c.timestamp,
          exitTimestamp: next.timestamp,
          entryPrice,
          exitPrice,
          pnlUsd: ast.positionSizeUsd * (returnPct / 100),
          returnPct,
          exitReason: "TAKE_PROFIT",
        };
      }

      const heldHours = (next.timestamp - c.timestamp) / 3600;
      if (heldHours >= ast.exit.maxHoldHours || k === sortedCandles.length - 1) {
        const exitPrice = next.close * (1 - slippageFactor);
        const returnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
        return {
          poolAddress: pool.address,
          poolName: pool.name,
          poolStatus: pool.status,
          entryTimestamp: c.timestamp,
          exitTimestamp: next.timestamp,
          entryPrice,
          exitPrice,
          pnlUsd: ast.positionSizeUsd * (returnPct / 100),
          returnPct,
          exitReason: "TIME_EXIT",
        };
      }
    }
  }

  return null;
}

function aggregateTrades(
  mode: "naive" | "reality",
  trades: SimulatedTrade[],
  startingCapitalUsd = 10_000
): BacktestResult {
  const sorted = [...trades].sort((a, b) => a.exitTimestamp - b.exitTimestamp);
  let equity = startingCapitalUsd;
  let peak = startingCapitalUsd;
  let maxDdPct = 0;
  let wins = 0;
  let rugs = 0;

  const equityCurve: EquityPoint[] = [
    {
      timestamp: sorted[0]?.entryTimestamp ?? Math.floor(Date.now() / 1000) - 86_400,
      equityUsd: startingCapitalUsd,
    },
  ];

  for (const t of sorted) {
    equity += t.pnlUsd;
    if (equity > peak) peak = equity;
    const ddPct = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
    if (ddPct > maxDdPct) maxDdPct = ddPct;
    if (t.pnlUsd > 0) wins++;
    if (t.exitReason === "RUG_EXIT") rugs++;

    equityCurve.push({
      timestamp: t.exitTimestamp,
      equityUsd: Math.round(equity * 100) / 100,
    });
  }

  const netPnlUsd = equity - startingCapitalUsd;
  const totalReturnPct = (netPnlUsd / startingCapitalUsd) * 100;

  return {
    mode,
    totalReturnPct: Math.round(totalReturnPct * 100) / 100,
    netPnlUsd: Math.round(netPnlUsd * 100) / 100,
    tradeCount: sorted.length,
    winRatePct: sorted.length > 0 ? Math.round((wins / sorted.length) * 10000) / 100 : 0,
    maxDrawdownPct: Math.round(maxDdPct * 100) / 100,
    rugsHitCount: rugs,
    equityCurve,
    trades: sorted,
  };
}

export function runComparativeBacktest(
  dataset: PoolDatasetItem[],
  ast: StrategyAST
): { naive: BacktestResult; reality: BacktestResult } {
  const activeOnly = dataset.filter((d) => d.pool.status === "active");

  const naiveTrades: SimulatedTrade[] = [];
  for (const item of activeOnly) {
    const t = simulatePool(item, ast, true);
    if (t) naiveTrades.push(t);
  }

  const realityTrades: SimulatedTrade[] = [];
  for (const item of dataset) {
    const t = simulatePool(item, ast, false);
    if (t) realityTrades.push(t);
  }

  return {
    naive: aggregateTrades("naive", naiveTrades),
    reality: aggregateTrades("reality", realityTrades),
  };
}
