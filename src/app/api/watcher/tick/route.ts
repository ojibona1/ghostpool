import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { pools, strategies, watcherAlerts } from "@/db/schema";
import type { StrategyAST } from "@/lib/strategy-schema";

export async function POST(req: Request) {
  try {
    await ensureSchema();
    const url = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const strategyId = body.strategyId as string | undefined;

    if (strategyId) {
      await db
        .update(strategies)
        .set({ watcherActive: true })
        .where(eq(strategies.id, strategyId));
    }

    const activeStrategies = await db
      .select()
      .from(strategies)
      .where(eq(strategies.watcherActive, true));

    const activePools = await db
      .select()
      .from(pools)
      .where(eq(pools.status, "active"));

    const now = Math.floor(Date.now() / 1000);
    const createdAlerts = [];

    for (const strat of activeStrategies) {
      const ast = JSON.parse(strat.refinedAstJson) as StrategyAST;
      for (const pool of activePools) {
        const ageHours = (now - pool.poolCreatedAt) / 3600;
        if (
          ageHours >= ast.entry.minPoolAgeHours &&
          pool.latestReserveUsd >= ast.entry.minReserveUsd
        ) {
          const actionPath = `${url.origin}/api/actions/trade?pool=${encodeURIComponent(pool.address)}`;
          const blinkUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(actionPath)}`;
          const alertId = crypto.randomUUID();
          const row = {
            id: alertId,
            strategyId: strat.id,
            poolAddress: pool.address,
            poolName: pool.name,
            reserveUsd: pool.latestReserveUsd,
            blinkUrl,
            triggeredAt: now,
          };
          await db.insert(watcherAlerts).values(row);
          createdAlerts.push(row);
          break; // 1 alert per strategy per tick
        }
      }
    }

    const recentAlerts = await db
      .select()
      .from(watcherAlerts)
      .orderBy(desc(watcherAlerts.triggeredAt))
      .limit(10);

    return NextResponse.json({
      newAlertsCount: createdAlerts.length,
      alerts: recentAlerts,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Watcher tick failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function GET() {
  await ensureSchema();
  const recentAlerts = await db
    .select()
    .from(watcherAlerts)
    .orderBy(desc(watcherAlerts.triggeredAt))
    .limit(10);
  return NextResponse.json({ alerts: recentAlerts });
}
