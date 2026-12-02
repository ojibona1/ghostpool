import { Connection, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { desc, eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { liquidityEvents, poolCandles, pools, strategies, watcherAlerts } from "@/db/schema";
import { diagnoseAndTuneStrategy } from "./ai";
import { runComparativeBacktest, type PoolDatasetItem } from "./backtester";
import { fetchPoolLiquidityEvents, fetchPoolOhlcv } from "./coingecko";
import { StrategyASTSchema, type StrategyAST } from "./strategy-schema";

export interface ToolContext {
  origin: string;
  walletAddress?: string;
}

export interface RegisteredTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (args: Record<string, unknown>, ctx: ToolContext) => Promise<unknown>;
}

async function loadDataset(): Promise<PoolDatasetItem[]> {
  await ensureSchema();
  const [allPools, allCandles, allEvents] = await Promise.all([
    db.select().from(pools),
    db.select().from(poolCandles),
    db.select().from(liquidityEvents),
  ]);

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

export const TOOL_REGISTRY: Record<string, RegisteredTool> = {
  query_pool_ledger: {
    name: "query_pool_ledger",
    description:
      "Search and filter tracked Solana DEX pools in the database by status (active, dead, rugged), DEX name, token pair search text, or minimum USD reserve.",
    parameters: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["all", "active", "dead", "rugged"],
          description: "Filter by pool status",
        },
        search: {
          type: "string",
          description: "Optional substring match on pool name, DEX, or address",
        },
        minReserveUsd: {
          type: "number",
          description: "Minimum latest USD reserve",
        },
        limit: {
          type: "number",
          description: "Max results to return (default 10)",
        },
      },
    },
    execute: async (args) => {
      await ensureSchema();
      const status = (args.status as string) || "all";
      const search = ((args.search as string) || "").trim().toLowerCase();
      const minReserveUsd = typeof args.minReserveUsd === "number" ? args.minReserveUsd : 0;
      const limit = typeof args.limit === "number" ? Math.min(args.limit, 25) : 10;

      const all = await db.select().from(pools).orderBy(desc(pools.latestReserveUsd));
      const filtered = all.filter((p) => {
        if (p.latestReserveUsd > 100_000_000) return false; // exclude spoofed outliers
        if (status !== "all" && p.status !== status) return false;
        if (p.latestReserveUsd < minReserveUsd) return false;
        if (
          search &&
          !p.name.toLowerCase().includes(search) &&
          !p.dex.toLowerCase().includes(search) &&
          !p.address.toLowerCase().includes(search)
        ) {
          return false;
        }
        return true;
      });

      return {
        totalMatching: filtered.length,
        pools: filtered.slice(0, limit).map((p) => ({
          address: p.address,
          name: p.name,
          dex: p.dex,
          reserveUsd: Math.round(p.latestReserveUsd),
          status: p.status,
        })),
      };
    },
  },

  inspect_pool_history: {
    name: "inspect_pool_history",
    description:
      "Inspect a specific Solana pool's OHLCV price/volume history and LP add/remove liquidity events (fetches live from CoinGecko Analyst API if not cached).",
    parameters: {
      type: "object",
      properties: {
        poolAddress: {
          type: "string",
          description: "Solana pool contract address",
        },
      },
      required: ["poolAddress"],
    },
    execute: async (args) => {
      await ensureSchema();
      const poolAddress = String(args.poolAddress || "").trim();
      const pool = await db.query.pools.findFirst({
        where: eq(pools.address, poolAddress),
      });

      let candles = await db
        .select()
        .from(poolCandles)
        .where(eq(poolCandles.poolAddress, poolAddress));
      let events = await db
        .select()
        .from(liquidityEvents)
        .where(eq(liquidityEvents.poolAddress, poolAddress));

      if (candles.length === 0 && process.env.COINGECKO_API_KEY) {
        const [liveCandles, liveEvents] = await Promise.all([
          fetchPoolOhlcv(poolAddress, "hour", 48).catch(() => []),
          fetchPoolLiquidityEvents(poolAddress, 1).catch(() => []),
        ]);
        candles = liveCandles.map((c) => ({
          poolAddress,
          timestamp: c.timestamp,
          timeframe: "hour",
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          volumeUsd: c.volumeUsd,
        }));
        events = liveEvents.map((e) => ({
          txHash: e.txHash,
          poolAddress,
          blockNumber: e.blockNumber,
          timestamp: e.timestamp,
          kind: e.kind,
          volumeUsd: e.volumeUsd,
          txFromAddress: e.txFromAddress,
        }));
      }

      const sortedCandles = [...candles].sort((a, b) => a.timestamp - b.timestamp);
      const firstPrice = sortedCandles[0]?.close ?? null;
      const lastPrice = sortedCandles.at(-1)?.close ?? null;
      const priceChangePct =
        firstPrice && lastPrice && firstPrice > 0
          ? Math.round(((lastPrice - firstPrice) / firstPrice) * 10000) / 100
          : null;

      return {
        pool: pool
          ? {
              address: pool.address,
              name: pool.name,
              dex: pool.dex,
              status: pool.status,
              reserveUsd: Math.round(pool.latestReserveUsd),
            }
          : { address: poolAddress, note: "Not in local ledger; fetched live" },
        candleCount: sortedCandles.length,
        priceChangePct,
        recentVolumeUsd: Math.round(
          sortedCandles.slice(-24).reduce((s, c) => s + c.volumeUsd, 0)
        ),
        liquidityEventsCount: events.length,
        majorLpRemovals: events
          .filter((e) => e.kind === "remove")
          .sort((a, b) => b.volumeUsd - a.volumeUsd)
          .slice(0, 5)
          .map((e) => ({
            timestamp: e.timestamp,
            volumeUsd: Math.round(e.volumeUsd),
          })),
      };
    },
  },

  run_backtest: {
    name: "run_backtest",
    description:
      "Run a survivorship-bias-free backtest comparing Ignoring Rugs (Naive) vs. Real World (including dead & rugged pools) and auto-tune a safer strategy.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Short strategy title" },
        promptSummary: { type: "string", description: "Plain-English summary of user intent" },
        minPoolAgeHours: { type: "number", description: "Minimum pool age in hours (default 1)" },
        maxPoolAgeHours: { type: "number", description: "Optional max pool age in hours" },
        minReserveUsd: { type: "number", description: "Minimum pool USD reserve (default 50000)" },
        minVolumeToReserveRatio: { type: "number", description: "Min 24h volume/reserve (default 0.2)" },
        dipPercent24h: { type: "number", description: "Optional 24h pullback % required" },
        requireNoMajorLpRemoval: { type: "boolean", description: "Skip pools with prior >30% LP removal" },
        takeProfitPct: { type: "number", description: "Take profit % (default 50)" },
        stopLossPct: { type: "number", description: "Stop loss % (default 25)" },
        maxHoldHours: { type: "number", description: "Max hold hours (default 72)" },
      },
      required: ["name", "promptSummary"],
    },
    execute: async (args) => {
      const dataset = await loadDataset();
      const ast: StrategyAST = StrategyASTSchema.parse({
        name: String(args.name || "Solana Strategy"),
        entry: {
          minPoolAgeHours: typeof args.minPoolAgeHours === "number" ? args.minPoolAgeHours : 1,
          maxPoolAgeHours: typeof args.maxPoolAgeHours === "number" ? args.maxPoolAgeHours : undefined,
          minReserveUsd: typeof args.minReserveUsd === "number" ? args.minReserveUsd : 50_000,
          minVolumeToReserveRatio:
            typeof args.minVolumeToReserveRatio === "number" ? args.minVolumeToReserveRatio : 0.2,
          dipPercent24h: typeof args.dipPercent24h === "number" ? args.dipPercent24h : undefined,
          requireNoMajorLpRemoval: Boolean(args.requireNoMajorLpRemoval),
        },
        exit: {
          takeProfitPct: typeof args.takeProfitPct === "number" ? args.takeProfitPct : 50,
          stopLossPct: typeof args.stopLossPct === "number" ? args.stopLossPct : 25,
          maxHoldHours: typeof args.maxHoldHours === "number" ? args.maxHoldHours : 72,
        },
        positionSizeUsd: 500,
        slippageBps: 150,
      });

      const promptSummary = String(args.promptSummary || ast.name);
      const { naive, reality } = runComparativeBacktest(dataset, ast);
      const diagnosis = await diagnoseAndTuneStrategy(promptSummary, ast, naive, reality);
      const tuned = runComparativeBacktest(dataset, diagnosis.refinedAst);

      const id = crypto.randomUUID();
      await db.insert(strategies).values({
        id,
        prompt: promptSummary,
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
        createdAt: Math.floor(Date.now() / 1000),
      });

      return {
        _kind: "backtest_result",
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
      };
    },
  },

  deploy_blink_watcher: {
    name: "deploy_blink_watcher",
    description:
      "Deploy a strategy watcher or create an execution alert for an active Solana pool. Pass strategyId ('latest' or a strategy ID) to activate a backtested strategy watcher and scan for matching pools, or pass poolAddress for a specific pool.",
    parameters: {
      type: "object",
      properties: {
        strategyId: {
          type: "string",
          description:
            "Optional strategy ID to activate as a watcher, or 'latest' for the most recently backtested strategy.",
        },
        poolAddress: {
          type: "string",
          description: "Optional Solana pool address; defaults to top active long-tail pool",
        },
      },
    },
    execute: async (args, ctx) => {
      await ensureSchema();
      const rawStratId = typeof args.strategyId === "string" ? args.strategyId.trim() : "";

      if (rawStratId) {
        const strat =
          rawStratId === "latest"
            ? await db.query.strategies.findFirst({ orderBy: [desc(strategies.createdAt)] })
            : await db.query.strategies.findFirst({ where: eq(strategies.id, rawStratId) });

        if (!strat) {
          return { error: "No matching backtested strategy found to deploy a watcher." };
        }

        await db
          .update(strategies)
          .set({ watcherActive: true })
          .where(eq(strategies.id, strat.id));

        const ast = JSON.parse(strat.refinedAstJson) as StrategyAST;
        const activePools = await db
          .select()
          .from(pools)
          .where(eq(pools.status, "active"))
          .orderBy(desc(pools.latestReserveUsd));

        const now = Math.floor(Date.now() / 1000);
        const matched =
          activePools.find((p) => {
            const ageHours = (now - p.poolCreatedAt) / 3600;
            return (
              ageHours >= ast.entry.minPoolAgeHours &&
              p.latestReserveUsd >= ast.entry.minReserveUsd
            );
          }) || activePools[0];

        if (!matched) {
          return {
            watcherActivated: true,
            strategyId: strat.id,
            message: "Watcher activated, but no active pools currently match.",
          };
        }

        const actionPath = `${ctx.origin}/api/actions/trade?pool=${encodeURIComponent(matched.address)}`;
        const blinkUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(actionPath)}`;
        const alert = {
          id: crypto.randomUUID(),
          strategyId: strat.id,
          poolAddress: matched.address,
          poolName: matched.name,
          reserveUsd: matched.latestReserveUsd,
          blinkUrl,
          triggeredAt: now,
        };
        await db.insert(watcherAlerts).values(alert);

        return {
          _kind: "blink_alert",
          watcherActivated: true,
          strategyId: strat.id,
          alert,
        };
      }

      const addr = typeof args.poolAddress === "string" ? args.poolAddress.trim() : "";
      const pool = addr
        ? await db.query.pools.findFirst({ where: eq(pools.address, addr) })
        : await db.query.pools.findFirst({
            where: eq(pools.status, "active"),
            orderBy: [desc(pools.latestReserveUsd)],
          });

      if (!pool) {
        return { error: "No matching active pool found to create a Blink." };
      }

      const actionPath = `${ctx.origin}/api/actions/trade?pool=${encodeURIComponent(pool.address)}`;
      const blinkUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(actionPath)}`;
      const alert = {
        id: crypto.randomUUID(),
        strategyId: "agent-direct",
        poolAddress: pool.address,
        poolName: pool.name,
        reserveUsd: pool.latestReserveUsd,
        blinkUrl,
        triggeredAt: Math.floor(Date.now() / 1000),
      };
      await db.insert(watcherAlerts).values(alert);

      return {
        _kind: "blink_alert",
        alert,
      };
    },
  },

  get_wallet_portfolio: {
    name: "get_wallet_portfolio",
    description:
      "Fetch the SOL balance and SPL token holdings for the user's connected Solana wallet (or a provided Solana address).",
    parameters: {
      type: "object",
      properties: {
        address: {
          type: "string",
          description: "Optional Solana address; defaults to the user's connected wallet",
        },
      },
    },
    execute: async (args, ctx) => {
      const addr = (typeof args.address === "string" && args.address.trim()) || ctx.walletAddress;
      if (!addr) {
        return { error: "No wallet is connected. Ask the user to connect a wallet via the SOL button." };
      }
      const pubkey = new PublicKey(addr);
      const rpcUrl = process.env.SOLANA_RPC_URL || clusterApiUrl("mainnet-beta");
      const connection = new Connection(rpcUrl, "confirmed");
      const tokenProgram = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

      const [lamports, tokenAccounts] = await Promise.all([
        connection.getBalance(pubkey),
        connection
          .getParsedTokenAccountsByOwner(pubkey, { programId: tokenProgram })
          .catch(() => ({ value: [] })),
      ]);

      const tokens = tokenAccounts.value
        .map((acc) => {
          const info = acc.account.data.parsed?.info;
          return {
            mint: String(info?.mint || ""),
            amount: Number(info?.tokenAmount?.uiAmount ?? 0),
          };
        })
        .filter((t) => t.amount > 0);

      return {
        address: pubkey.toBase58(),
        solBalance: lamports / LAMPORTS_PER_SOL,
        tokenCount: tokens.length,
        tokens: tokens.slice(0, 20),
      };
    },
  },
};

export const TOOL_DEFINITIONS = Object.values(TOOL_REGISTRY).map((t) => ({
  type: "function" as const,
  function: {
    name: t.name,
    description: t.description,
    parameters: t.parameters,
  },
}));

export async function executeTool(
  name: string,
  rawArgs: string | Record<string, unknown>,
  ctx: ToolContext
): Promise<unknown> {
  const tool = TOOL_REGISTRY[name];
  if (!tool) {
    return { error: `Unknown tool: ${name}` };
  }
  const parsedArgs =
    typeof rawArgs === "string" ? (JSON.parse(rawArgs || "{}") as Record<string, unknown>) : rawArgs;
  return tool.execute(parsedArgs, ctx);
}
