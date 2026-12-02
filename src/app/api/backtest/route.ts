import { NextResponse } from "next/server";
import { z } from "zod";
import { db, ensureSchema } from "@/db";
import { liquidityEvents, poolCandles, pools, strategies } from "@/db/schema";
import { diagnoseAndTuneStrategy, parseStrategyPrompt } from "@/lib/ai";
import { runComparativeBacktest, type PoolDatasetItem } from "@/lib/backtester";

const RequestSchema = z.object({
  prompt: z.string().min(5).max(1000),
});

async function loadDataset(): Promise<PoolDatasetItem[]> {
  await ensureSchema();
  const [allPools, allCandles, allEvents] = await Promise.all([
    db.select().from(pools),
    db.select().from(poolCandles),
    db.select().from(liquidityEvents),
  ]);

  if (allPools.length === 0) {
    throw new Error("No pools in database yet. Run `npm run ingest` to fetch live Solana pools from CoinGecko.");
  }

  const candlesByPool = new Map<string, typeof allCandles>();
  for (const c of allCandles) {
    const arr = candlesByPool.get(c.poolAddress) || [];
    arr.push(c);
    candlesByPool.set(c.poolAddress, arr);
  }

  const eventsByPool = new Map<string, typeof allEvents>();
  for (const ev of allEvents) {
    const arr = eventsByPool.get(ev.poolAddress) || [];
    arr.push(ev);
    eventsByPool.set(ev.poolAddress, arr);
  }

  return allPools.map((pool) => ({
    pool,
    candles: candlesByPool.get(pool.address) || [],
    liquidityEvents: eventsByPool.get(pool.address) || [],
  }));
}

export async function POST(req: Request) {
  try {
    const json = await req.json();
    const { prompt } = RequestSchema.parse(json);

    const dataset = await loadDataset();
    const ast = await parseStrategyPrompt(prompt);
    const { naive, reality } = runComparativeBacktest(dataset, ast);

    const diagnosis = await diagnoseAndTuneStrategy(prompt, ast, naive, reality);
    const tuned = runComparativeBacktest(dataset, diagnosis.refinedAst);

    const id = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);

    await db.insert(strategies).values({
      id,
      prompt,
      astJson: JSON.stringify(ast),
      naiveResultJson: JSON.stringify(naive),
      realityResultJson: JSON.stringify(reality),
      diagnosis: JSON.stringify({
        summary: diagnosis.summary,
        failurePatterns: diagnosis.failurePatterns,
      }),
      refinedAstJson: JSON.stringify(diagnosis.refinedAst),
      refinedResultJson: JSON.stringify(tuned.reality),
      watcherActive: false,
      createdAt: now,
    });

    return NextResponse.json({
      strategyId: id,
      datasetStats: {
        totalPools: dataset.length,
        activePools: dataset.filter((d) => d.pool.status === "active").length,
        deadOrRuggedPools: dataset.filter((d) => d.pool.status !== "active").length,
      },
      ast,
      naive,
      reality,
      diagnosis: {
        summary: diagnosis.summary,
        failurePatterns: diagnosis.failurePatterns,
      },
      refinedAst: diagnosis.refinedAst,
      tunedReality: tuned.reality,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Backtest failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
