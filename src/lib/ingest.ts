import { eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { liquidityEvents, poolCandles, pools } from "@/db/schema";
import { invalidateCache } from "./cache";
import {
  fetchNewSolanaPools,
  fetchPoolLiquidityEvents,
  fetchPoolOhlcv,
  fetchPoolsMegafilter,
  type ParsedPool,
} from "./coingecko";

let lastIngestMs = 0;
let activeIngestPromise: Promise<{ processed: number }> | null = null;

function classifyPoolStatus(
  initialReserveUsd: number,
  latestReserveUsd: number,
  events: Array<{ kind: "add" | "remove"; volumeUsd: number; timestamp: number }>,
  candles: Array<{ timestamp: number; volumeUsd: number }>
): { status: "active" | "dead" | "rugged"; diedAt: number | null } {
  const majorRemoval = events.find(
    (e) => e.kind === "remove" && initialReserveUsd > 0 && e.volumeUsd >= initialReserveUsd * 0.8
  );
  if (majorRemoval || (initialReserveUsd >= 5000 && latestReserveUsd < 500)) {
    return {
      status: "rugged",
      diedAt: majorRemoval?.timestamp ?? candles.at(-1)?.timestamp ?? Math.floor(Date.now() / 1000),
    };
  }

  const recentCandles = candles.slice(-48);
  const recentVol = recentCandles.reduce((sum, c) => sum + c.volumeUsd, 0);
  if (latestReserveUsd < 1000 && recentVol === 0) {
    return {
      status: "dead",
      diedAt: candles.at(-1)?.timestamp ?? Math.floor(Date.now() / 1000),
    };
  }

  return { status: "active", diedAt: null };
}

async function upsertAndEnrichPool(p: ParsedPool): Promise<void> {
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await db.query.pools.findFirst({
    where: eq(pools.address, p.address),
  });

  const initialReserve = existing?.initialReserveUsd ?? p.reserveUsd;

  const [candles, events] = await Promise.all([
    fetchPoolOhlcv(p.address, "hour", 168).catch(() => []),
    fetchPoolLiquidityEvents(p.address, 2).catch(() => []),
  ]);

  const { status, diedAt } = classifyPoolStatus(initialReserve, p.reserveUsd, events, candles);

  await db
    .insert(pools)
    .values({
      address: p.address,
      network: "solana",
      name: p.name,
      dex: p.dex,
      baseTokenAddress: p.baseTokenAddress,
      quoteTokenAddress: p.quoteTokenAddress,
      poolCreatedAt: p.poolCreatedAt,
      firstSeenAt: existing?.firstSeenAt ?? nowSec,
      initialReserveUsd: initialReserve,
      latestReserveUsd: p.reserveUsd,
      status,
      diedAt,
    })
    .onConflictDoUpdate({
      target: pools.address,
      set: {
        latestReserveUsd: p.reserveUsd,
        status,
        diedAt,
      },
    });

  for (const c of candles) {
    await db
      .insert(poolCandles)
      .values({
        poolAddress: p.address,
        timestamp: c.timestamp,
        timeframe: "hour",
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volumeUsd: c.volumeUsd,
      })
      .onConflictDoNothing();
  }

  for (const ev of events) {
    await db
      .insert(liquidityEvents)
      .values({
        txHash: ev.txHash,
        poolAddress: p.address,
        blockNumber: ev.blockNumber,
        timestamp: ev.timestamp,
        kind: ev.kind,
        volumeUsd: ev.volumeUsd,
        txFromAddress: ev.txFromAddress,
      })
      .onConflictDoNothing();
  }
}

export async function ingestSolanaPools(limit = 25): Promise<{ processed: number }> {
  if (activeIngestPromise) return activeIngestPromise;

  activeIngestPromise = (async () => {
    await ensureSchema();
    const [newPools, activePools] = await Promise.all([
      fetchNewSolanaPools(1),
      fetchPoolsMegafilter({ page: 1, reserveUsdMin: 10_000 }),
    ]);

    const combined = new Map<string, ParsedPool>();
    for (const p of [...newPools, ...activePools]) {
      combined.set(p.address, p);
    }

    const batch = Array.from(combined.values()).slice(0, limit);
    let processed = 0;

    for (const p of batch) {
      await upsertAndEnrichPool(p);
      processed++;
    }

    lastIngestMs = Date.now();
    invalidateCache("pools:");
    return { processed };
  })().finally(() => {
    activeIngestPromise = null;
  });

  return activeIngestPromise;
}

/**
 * Triggers a background CoinGecko sync if no sync has happened in the last `staleMs`
 * (default 2 minutes). Safe to call on every GET /api/pools request.
 */
export function maybeTriggerBackgroundIngest(staleMs = 2 * 60 * 1000): boolean {
  if (!process.env.COINGECKO_API_KEY) return false;
  if (activeIngestPromise) return true;
  if (Date.now() - lastIngestMs < staleMs) return false;

  void ingestSolanaPools(25).catch((err) => {
    console.error("[auto-ingest] Background sync failed:", err);
  });
  return true;
}
