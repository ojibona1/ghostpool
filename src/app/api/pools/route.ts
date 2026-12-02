import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, ensureSchema } from "@/db";
import { liquidityEvents, poolCandles, pools } from "@/db/schema";
import { getCached } from "@/lib/cache";
import { ingestSolanaPools, maybeTriggerBackgroundIngest } from "@/lib/ingest";

type OverviewWindow = "24h" | "7d" | "30d" | "all";

const WINDOW_SECONDS: Record<OverviewWindow, number> = {
  "24h": 24 * 3600,
  "7d": 7 * 24 * 3600,
  "30d": 30 * 24 * 3600,
  all: 0,
};

export async function GET(req: Request) {
  try {
    maybeTriggerBackgroundIngest(2 * 60 * 1000);

    const { searchParams } = new URL(req.url);
    const rawWindow = (searchParams.get("window") || "all").toLowerCase();
    const windowKey: OverviewWindow =
      rawWindow === "24h" || rawWindow === "7d" || rawWindow === "30d" ? rawWindow : "all";

    const payload = await getCached(`pools:overview:${windowKey}`, 30_000, async () => {
      await ensureSchema();
      let allPools = await db.select().from(pools).orderBy(desc(pools.latestReserveUsd));

      if (allPools.length === 0 && process.env.COINGECKO_API_KEY) {
        await ingestSolanaPools(25);
        allPools = await db.select().from(pools).orderBy(desc(pools.latestReserveUsd));
      }

      const [rawCandles, rawEvents] = await Promise.all([
        db.select().from(poolCandles),
        db.select().from(liquidityEvents),
      ]);

      const spanSec = WINDOW_SECONDS[windowKey];
      const maxTs = Math.max(
        rawCandles.reduce((m, c) => (c.timestamp > m ? c.timestamp : m), 0),
        rawEvents.reduce((m, e) => (e.timestamp > m ? e.timestamp : m), 0),
        allPools.reduce((m, p) => (p.poolCreatedAt > m ? p.poolCreatedAt : m), 0)
      );
      const cutoffSec = spanSec > 0 && maxTs > 0 ? maxTs - spanSec : 0;

      const allCandles =
        cutoffSec > 0 ? rawCandles.filter((c) => c.timestamp >= cutoffSec) : rawCandles;
      const allEvents =
        cutoffSec > 0 ? rawEvents.filter((e) => e.timestamp >= cutoffSec) : rawEvents;

      const windowPools =
        cutoffSec > 0
          ? allPools.filter(
              (p) => p.poolCreatedAt >= cutoffSec || (p.diedAt !== null && p.diedAt >= cutoffSec)
            )
          : allPools;
      const scopedPools = windowPools.length > 0 ? windowPools : allPools;

      const activeCount = scopedPools.filter((p) => p.status === "active").length;
      const deadCount = scopedPools.filter((p) => p.status === "dead").length;
      const ruggedCount = scopedPools.filter((p) => p.status === "rugged").length;

      const sanePools = scopedPools.filter((p) => p.latestReserveUsd <= 100_000_000);
      const totalReserveUsd = sanePools.reduce((s, p) => s + p.latestReserveUsd, 0);

      const survivalSeries = [
        { label: "Active", value: activeCount },
        { label: "Dead", value: deadCount },
        { label: "Rugged", value: ruggedCount },
      ];

      const topPoolsSeries = sanePools
        .filter((p) => p.latestReserveUsd > 0 && p.latestReserveUsd < 5_000_000)
        .slice(0, 6)
        .map((p) => ({
          label: p.name.split("/")[0]?.trim().slice(0, 8) || p.address.slice(0, 4),
          value: Math.round(p.latestReserveUsd),
        }));

      const volByHour = new Map<number, number>();
      for (const c of allCandles) {
        volByHour.set(c.timestamp, (volByHour.get(c.timestamp) || 0) + c.volumeUsd);
      }
      const volumeSeries = Array.from(volByHour.entries())
        .sort((a, b) => a[0] - b[0])
        .slice(-16)
        .map(([ts, vol]) => ({
          label: new Date(ts * 1000).getUTCHours() + "h",
          value: Math.round(vol),
        }));

      let addVol = 0;
      let removeVol = 0;
      for (const ev of allEvents) {
        if (ev.kind === "add") addVol += ev.volumeUsd;
        else removeVol += ev.volumeUsd;
      }
      const liquidityFlowSeries = [
        { label: "LP Add", value: Math.round(addVol) },
        { label: "LP Remove", value: Math.round(removeVol) },
      ];

      const totalVolume24h = volumeSeries.reduce((s, v) => s + v.value, 0);

      const dexMap = new Map<
        string,
        { dex: string; totalPools: number; active: number; deadOrRugged: number; reserveUsd: number }
      >();
      for (const p of allPools) {
        const entry = dexMap.get(p.dex) || {
          dex: p.dex,
          totalPools: 0,
          active: 0,
          deadOrRugged: 0,
          reserveUsd: 0,
        };
        entry.totalPools++;
        if (p.status === "active") entry.active++;
        else entry.deadOrRugged++;
        if (p.latestReserveUsd <= 100_000_000) entry.reserveUsd += p.latestReserveUsd;
        dexMap.set(p.dex, entry);
      }
      const dexBreakdown = Array.from(dexMap.values())
        .map((d) => ({ ...d, reserveUsd: Math.round(d.reserveUsd) }))
        .sort((a, b) => b.totalPools - a.totalPools);

      const ruggedPools = allPools
        .filter((p) => p.status !== "active")
        .map((p) => ({
          address: p.address,
          name: p.name,
          dex: p.dex,
          status: p.status,
          initialReserveUsd: Math.round(p.initialReserveUsd),
          latestReserveUsd: Math.round(p.latestReserveUsd),
          diedAt: p.diedAt,
        }));

      const poolNameByAddr = new Map(allPools.map((p) => [p.address, p.name]));
      const recentEvents = [...allEvents]
        .sort((a, b) => b.timestamp - a.timestamp)
        .slice(0, 150)
        .map((ev) => ({
          txHash: ev.txHash,
          poolAddress: ev.poolAddress,
          poolName: poolNameByAddr.get(ev.poolAddress) || ev.poolAddress.slice(0, 8),
          kind: ev.kind,
          volumeUsd: Math.round(ev.volumeUsd),
          timestamp: ev.timestamp,
        }));

      return {
        stats: {
          totalPools: scopedPools.length,
          activePools: activeCount,
          deadOrRuggedPools: deadCount + ruggedCount,
          totalReserveUsd: Math.round(totalReserveUsd),
          totalVolume24h: Math.round(totalVolume24h),
          totalLiqEvents: allEvents.length,
        },
        charts: {
          survivalSeries,
          topPoolsSeries,
          volumeSeries,
          liquidityFlowSeries,
        },
        dexBreakdown,
        ruggedPools,
        recentEvents,
        pools: allPools,
      };
    });

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load pools";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
