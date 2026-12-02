import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureSchema } from "@/db";
import { liquidityEvents, poolCandles, pools } from "@/db/schema";
import { getCached } from "@/lib/cache";
import { fetchPoolLiquidityEvents, fetchPoolOhlcv, fetchPoolTrades } from "@/lib/coingecko";

export async function GET(
  _req: Request,
  context: { params: Promise<{ address: string }> }
) {
  try {
    await ensureSchema();
    const { address } = await context.params;

    const payload = await getCached(`pool:detail:${address}`, 15_000, async () => {
      const pool = await db.query.pools.findFirst({
        where: eq(pools.address, address),
      });
      if (!pool) return null;

      let [candles, events, trades] = await Promise.all([
        db.select().from(poolCandles).where(eq(poolCandles.poolAddress, address)),
        db.select().from(liquidityEvents).where(eq(liquidityEvents.poolAddress, address)),
        process.env.COINGECKO_API_KEY
          ? fetchPoolTrades(address).catch(() => [])
          : Promise.resolve([]),
      ]);

      if (candles.length === 0 && process.env.COINGECKO_API_KEY) {
        const liveCandles = await fetchPoolOhlcv(address, "hour", 168).catch(() => []);
        candles = liveCandles.map((c) => ({
          poolAddress: address,
          timestamp: c.timestamp,
          timeframe: "hour",
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volumeUsd: c.volumeUsd,
        }));
      }

      if (events.length === 0 && process.env.COINGECKO_API_KEY) {
        const liveEvents = await fetchPoolLiquidityEvents(address, 1).catch(() => []);
        events = liveEvents.map((e) => ({
          txHash: e.txHash,
          poolAddress: address,
          blockNumber: e.blockNumber,
          timestamp: e.timestamp,
          kind: e.kind,
          volumeUsd: e.volumeUsd,
          txFromAddress: e.txFromAddress,
        }));
      }

      return {
        pool,
        candles: [...candles].sort((a, b) => a.timestamp - b.timestamp),
        events: [...events].sort((a, b) => b.timestamp - a.timestamp),
        trades,
      };
    });

    if (!payload) {
      return NextResponse.json({ error: "Pool not found" }, { status: 404 });
    }

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load pool";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
