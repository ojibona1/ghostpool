import {
  sqliteTable,
  text,
  real,
  integer,
  index,
  primaryKey,
} from "drizzle-orm/sqlite-core";

export const pools = sqliteTable(
  "pools",
  {
    address: text("address").primaryKey(),
    network: text("network").notNull().default("solana"),
    name: text("name").notNull(),
    dex: text("dex").notNull(),
    baseTokenAddress: text("base_token_address").notNull(),
    quoteTokenAddress: text("quote_token_address").notNull(),
    poolCreatedAt: integer("pool_created_at").notNull(), // Unix seconds
    firstSeenAt: integer("first_seen_at").notNull(), // Unix seconds
    initialReserveUsd: real("initial_reserve_usd").notNull(),
    latestReserveUsd: real("latest_reserve_usd").notNull(),
    status: text("status", { enum: ["active", "dead", "rugged"] })
      .notNull()
      .default("active"),
    diedAt: integer("died_at"), // Unix seconds if dead/rugged
  },
  (t) => [
    index("pools_status_idx").on(t.status),
    index("pools_created_idx").on(t.poolCreatedAt),
  ]
);

export const poolCandles = sqliteTable(
  "pool_candles",
  {
    poolAddress: text("pool_address").notNull(),
    timestamp: integer("timestamp").notNull(), // Unix seconds
    timeframe: text("timeframe").notNull().default("hour"),
    open: real("open").notNull(),
    high: real("high").notNull(),
    low: real("low").notNull(),
    close: real("close").notNull(),
    volumeUsd: real("volume_usd").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.poolAddress, t.timeframe, t.timestamp] }),
    index("candles_pool_ts_idx").on(t.poolAddress, t.timestamp),
  ]
);

export const liquidityEvents = sqliteTable(
  "liquidity_events",
  {
    txHash: text("tx_hash").primaryKey(),
    poolAddress: text("pool_address").notNull(),
    blockNumber: integer("block_number").notNull(),
    timestamp: integer("timestamp").notNull(), // Unix seconds
    kind: text("kind", { enum: ["add", "remove"] }).notNull(),
    volumeUsd: real("volume_usd").notNull(),
    txFromAddress: text("tx_from_address").notNull(),
  },
  (t) => [index("liq_pool_ts_idx").on(t.poolAddress, t.timestamp)]
);

export const strategies = sqliteTable("strategies", {
  id: text("id").primaryKey(),
  prompt: text("prompt").notNull(),
  astJson: text("ast_json").notNull(),
  naiveResultJson: text("naive_result_json").notNull(),
  realityResultJson: text("reality_result_json").notNull(),
  diagnosis: text("diagnosis").notNull(),
  refinedAstJson: text("refined_ast_json").notNull(),
  refinedResultJson: text("refined_result_json").notNull(),
  watcherActive: integer("watcher_active", { mode: "boolean" })
    .notNull()
    .default(false),
  createdAt: integer("created_at").notNull(),
});

export const watcherAlerts = sqliteTable("watcher_alerts", {
  id: text("id").primaryKey(),
  strategyId: text("strategy_id").notNull(),
  poolAddress: text("pool_address").notNull(),
  poolName: text("pool_name").notNull(),
  reserveUsd: real("reserve_usd").notNull(),
  blinkUrl: text("blink_url").notNull(),
  triggeredAt: integer("triggered_at").notNull(),
});

export const plugins = sqliteTable("plugins", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  kind: text("kind", { enum: ["builtin", "http"] }).notNull().default("builtin"),
  pluginType: text("plugin_type", { enum: ["connector", "skill", "connector+skill"] })
    .notNull()
    .default("connector"),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  endpointUrl: text("endpoint_url"),
  skillPrompt: text("skill_prompt"),
  toolNamesJson: text("tool_names_json").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const agentFeedback = sqliteTable("agent_feedback", {
  id: text("id").primaryKey(),
  messageId: text("message_id").notNull(),
  userPrompt: text("user_prompt").notNull(),
  assistantReply: text("assistant_reply").notNull(),
  toolsUsedJson: text("tools_used_json").notNull(),
  rating: text("rating", { enum: ["good", "bad"] }).notNull(),
  createdAt: integer("created_at").notNull(),
});

export type PoolRow = typeof pools.$inferSelect;
export type CandleRow = typeof poolCandles.$inferSelect;
export type LiquidityEventRow = typeof liquidityEvents.$inferSelect;
export type StrategyRow = typeof strategies.$inferSelect;
export type WatcherAlertRow = typeof watcherAlerts.$inferSelect;
export type PluginRow = typeof plugins.$inferSelect;
export type AgentFeedbackRow = typeof agentFeedback.$inferSelect;
