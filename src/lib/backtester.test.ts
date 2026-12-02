import { describe, expect, it } from "vitest";
import { runComparativeBacktest, type PoolDatasetItem } from "./backtester";
import type { StrategyAST } from "./strategy-schema";

const BASE_AST: StrategyAST = {
  name: "Test Strategy",
  entry: {
    minPoolAgeHours: 1,
    minReserveUsd: 50_000,
    minVolumeToReserveRatio: 0.1,
    requireNoMajorLpRemoval: false,
  },
  exit: {
    takeProfitPct: 40,
    stopLossPct: 20,
    maxHoldHours: 48,
  },
  positionSizeUsd: 1_000,
  slippageBps: 100,
};

function makeDataset(): PoolDatasetItem[] {
  const t0 = 1_700_000_000;
  const hour = 3600;

  return [
    {
      pool: {
        address: "ActiveWinner",
        network: "solana",
        name: "WIN / SOL",
        dex: "raydium",
        baseTokenAddress: "WinMint",
        quoteTokenAddress: "So11111111111111111111111111111111111111112",
        poolCreatedAt: t0 - 10 * hour,
        firstSeenAt: t0,
        initialReserveUsd: 100_000,
        latestReserveUsd: 150_000,
        status: "active",
        diedAt: null,
      },
      candles: [
        { poolAddress: "ActiveWinner", timestamp: t0, timeframe: "hour", open: 1, high: 1.02, low: 0.99, close: 1, volumeUsd: 20_000 },
        { poolAddress: "ActiveWinner", timestamp: t0 + hour, timeframe: "hour", open: 1, high: 1.5, low: 1, close: 1.45, volumeUsd: 30_000 },
      ],
      liquidityEvents: [],
    },
    {
      pool: {
        address: "RuggedPool",
        network: "solana",
        name: "RUG / SOL",
        dex: "pump-fun",
        baseTokenAddress: "RugMint",
        quoteTokenAddress: "So11111111111111111111111111111111111111112",
        poolCreatedAt: t0 - 2 * hour,
        firstSeenAt: t0,
        initialReserveUsd: 80_000,
        latestReserveUsd: 100,
        status: "rugged",
        diedAt: t0 + hour,
      },
      candles: [
        { poolAddress: "RuggedPool", timestamp: t0, timeframe: "hour", open: 1, high: 1.02, low: 0.99, close: 1, volumeUsd: 20_000 },
        // Price stays flat in candle data, but LP is pulled!
        { poolAddress: "RuggedPool", timestamp: t0 + hour, timeframe: "hour", open: 1, high: 1.01, low: 0.99, close: 1, volumeUsd: 0 },
      ],
      liquidityEvents: [
        {
          txHash: "rug_tx_1",
          poolAddress: "RuggedPool",
          blockNumber: 123,
          timestamp: t0 + 1800,
          kind: "remove",
          volumeUsd: 78_000,
          txFromAddress: "Rugger",
        },
      ],
    },
  ];
}

describe("runComparativeBacktest", () => {
  it("exposes survivorship bias when a rugged pool drains LP", () => {
    const dataset = makeDataset();
    const { naive, reality } = runComparativeBacktest(dataset, BASE_AST);

    expect(naive.tradeCount).toBe(1);
    expect(naive.totalReturnPct).toBeGreaterThan(0);
    expect(naive.rugsHitCount).toBe(0);

    expect(reality.tradeCount).toBe(2);
    expect(reality.rugsHitCount).toBe(1);
    expect(reality.totalReturnPct).toBeLessThan(naive.totalReturnPct);
  });

  it("avoids early-age rugged pools when minPoolAgeHours is tightened", () => {
    const dataset = makeDataset();
    const tunedAst: StrategyAST = {
      ...BASE_AST,
      entry: {
        ...BASE_AST.entry,
        minPoolAgeHours: 6,
      },
    };
    const { reality } = runComparativeBacktest(dataset, tunedAst);
    expect(reality.rugsHitCount).toBe(0);
    expect(reality.totalReturnPct).toBeGreaterThan(0);
  });
});
