import { eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { plugins, type PluginRow } from "@/db/schema";
import { executeTool, TOOL_DEFINITIONS, type ToolContext } from "./tools";

export type PluginType = "connector" | "skill" | "connector+skill";

const BUILTIN_PLUGINS: Array<{
  id: string;
  name: string;
  description: string;
  pluginType: PluginType;
  skillPrompt?: string;
  toolNames: string[];
}> = [
  {
    id: "coingecko-data",
    name: "CoinGecko Onchain Data",
    description: "Query live Solana pool ledger, OHLCV candles, LP events, and connected wallet holdings.",
    pluginType: "connector",
    toolNames: ["query_pool_ledger", "inspect_pool_history", "get_wallet_portfolio"],
  },
  {
    id: "deadpool-backtester",
    name: "Dead-Pool Backtester",
    description: "Simulate strategies against active + dead/rugged pools and auto-tune filters.",
    pluginType: "connector+skill",
    skillPrompt:
      "Always highlight the difference between Ignoring Rugs (Naive) and Real World (With Rugs), and explain how LP removals affect stop-losses.",
    toolNames: ["run_backtest"],
  },
  {
    id: "jupiter-blinks",
    name: "Jupiter Blink Executor",
    description: "Generate non-custodial 1-click Jupiter v6 Solana Action Blinks.",
    pluginType: "connector",
    toolNames: ["deploy_blink_watcher"],
  },
  {
    id: "strategy-builder",
    name: "Strategy Builder",
    description:
      "Guide users step-by-step from a trading idea to a backtested, saved, and watch-ready Solana strategy.",
    pluginType: "skill",
    skillPrompt:
      "When a user wants to create a trading strategy: (1) If key parameters are unclear, ask 1 to 2 brief questions covering pool age, minimum liquidity, entry trigger, take-profit, stop-loss, and LP-removal safety; if they want defaults or gave enough detail, proceed directly. (2) Call run_backtest to simulate, tune, and save the strategy. (3) Present the final entry/exit rules and key backtest metrics concisely, then offer to activate a watcher for that strategyId via deploy_blink_watcher.",
    toolNames: [],
  },
];

export async function ensureBuiltinPlugins(): Promise<void> {
  await ensureSchema();
  const now = Math.floor(Date.now() / 1000);
  for (const p of BUILTIN_PLUGINS) {
    await db
      .insert(plugins)
      .values({
        id: p.id,
        name: p.name,
        description: p.description,
        kind: "builtin",
        pluginType: p.pluginType,
        enabled: true,
        endpointUrl: null,
        skillPrompt: p.skillPrompt ?? null,
        toolNamesJson: JSON.stringify(p.toolNames),
        createdAt: now,
      })
      .onConflictDoUpdate({
        target: plugins.id,
        set: {
          toolNamesJson: JSON.stringify(p.toolNames),
        },
      });
  }
}

export async function listPlugins(): Promise<PluginRow[]> {
  await ensureBuiltinPlugins();
  return db.select().from(plugins);
}

export async function togglePlugin(id: string, enabled: boolean): Promise<void> {
  await ensureBuiltinPlugins();
  await db.update(plugins).set({ enabled }).where(eq(plugins.id, id));
}

export async function addCustomPlugin(input: {
  name: string;
  description: string;
  pluginType: PluginType;
  endpointUrl?: string;
  skillPrompt?: string;
}): Promise<PluginRow> {
  await ensureBuiltinPlugins();
  const hasConnector = input.pluginType === "connector" || input.pluginType === "connector+skill";
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 32);
  const toolNames = hasConnector ? [`plugin_${slug || "custom"}`] : [];

  const row: PluginRow = {
    id: crypto.randomUUID(),
    name: input.name,
    description: input.description,
    kind: "http",
    pluginType: input.pluginType,
    enabled: true,
    endpointUrl: hasConnector ? input.endpointUrl || null : null,
    skillPrompt: input.skillPrompt?.trim() || null,
    toolNamesJson: JSON.stringify(toolNames),
    createdAt: Math.floor(Date.now() / 1000),
  };
  await db.insert(plugins).values(row);
  return row;
}

export async function deletePlugin(id: string): Promise<void> {
  await ensureBuiltinPlugins();
  const existing = await db.query.plugins.findFirst({ where: eq(plugins.id, id) });
  if (existing && existing.kind === "http") {
    await db.delete(plugins).where(eq(plugins.id, id));
  }
}

export async function getActivePluginContext() {
  const all = await listPlugins();
  const enabledBuiltins = new Set<string>();
  const skillInstructions: string[] = [];
  const httpTools: Array<{
    type: "function";
    function: {
      name: string;
      description: string;
      parameters: Record<string, unknown>;
    };
  }> = [];

  for (const p of all) {
    if (!p.enabled) continue;
    const names = JSON.parse(p.toolNamesJson) as string[];

    if ((p.pluginType === "skill" || p.pluginType === "connector+skill") && p.skillPrompt) {
      skillInstructions.push(`[Skill: ${p.name}]\n${p.skillPrompt}`);
    }

    if (p.pluginType === "connector" || p.pluginType === "connector+skill") {
      if (p.kind === "builtin") {
        for (const n of names) enabledBuiltins.add(n);
      } else if (p.kind === "http" && p.endpointUrl && names[0]) {
        httpTools.push({
          type: "function",
          function: {
            name: names[0],
            description: p.description,
            parameters: {
              type: "object",
              properties: {
                query: {
                  type: "string",
                  description: "Input query or parameters to pass to this connector endpoint",
                },
              },
              required: ["query"],
            },
          },
        });
      }
    }
  }

  const activeBuiltins = TOOL_DEFINITIONS.filter((t) =>
    enabledBuiltins.has(t.function.name)
  );
  return {
    tools: [...activeBuiltins, ...httpTools],
    skillsBlock: skillInstructions.join("\n\n"),
  };
}

export async function executeAgentTool(
  name: string,
  rawArgs: string | Record<string, unknown>,
  ctx: ToolContext
): Promise<unknown> {
  if (!name.startsWith("plugin_")) {
    return executeTool(name, rawArgs, ctx);
  }

  const all = await listPlugins();
  const match = all.find((p) => {
    if (!p.enabled || p.kind !== "http") return false;
    const names = JSON.parse(p.toolNamesJson) as string[];
    return names.includes(name);
  });

  if (!match || !match.endpointUrl) {
    return { error: `Plugin tool ${name} is disabled or missing endpoint` };
  }

  const parsedArgs =
    typeof rawArgs === "string" ? (JSON.parse(rawArgs || "{}") as Record<string, unknown>) : rawArgs;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(match.endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsedArgs),
      signal: controller.signal,
    });
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      return { status: res.status, response: text.slice(0, 1500) };
    }
  } catch (err) {
    return { error: err instanceof Error ? err.message : "HTTP plugin call failed" };
  } finally {
    clearTimeout(timer);
  }
}
