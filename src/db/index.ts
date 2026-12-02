import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

const url =
  process.env.TURSO_DATABASE_URL ||
  process.env.DATABASE_URL ||
  "file:./data/ghostpool.db";
const authToken =
  process.env.TURSO_AUTH_TOKEN || process.env.DATABASE_AUTH_TOKEN;

const client = createClient(authToken ? { url, authToken } : { url });

export const db = drizzle(client, { schema });

/**
 * Ensures tables exist when running in a fresh local environment
 * without requiring a separate migration step.
 */
export async function ensureSchema(): Promise<void> {
  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS pools (
      address TEXT PRIMARY KEY,
      network TEXT NOT NULL DEFAULT 'solana',
      name TEXT NOT NULL,
      dex TEXT NOT NULL,
      base_token_address TEXT NOT NULL,
      quote_token_address TEXT NOT NULL,
      pool_created_at INTEGER NOT NULL,
      first_seen_at INTEGER NOT NULL,
      initial_reserve_usd REAL NOT NULL,
      latest_reserve_usd REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      died_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS pools_status_idx ON pools(status);
    CREATE INDEX IF NOT EXISTS pools_created_idx ON pools(pool_created_at);

    CREATE TABLE IF NOT EXISTS pool_candles (
      pool_address TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      timeframe TEXT NOT NULL DEFAULT 'hour',
      open REAL NOT NULL,
      high REAL NOT NULL,
      low REAL NOT NULL,
      close REAL NOT NULL,
      volume_usd REAL NOT NULL,
      PRIMARY KEY (pool_address, timeframe, timestamp)
    );
    CREATE INDEX IF NOT EXISTS candles_pool_ts_idx ON pool_candles(pool_address, timestamp);

    CREATE TABLE IF NOT EXISTS liquidity_events (
      tx_hash TEXT PRIMARY KEY,
      pool_address TEXT NOT NULL,
      block_number INTEGER NOT NULL,
      timestamp INTEGER NOT NULL,
      kind TEXT NOT NULL,
      volume_usd REAL NOT NULL,
      tx_from_address TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS liq_pool_ts_idx ON liquidity_events(pool_address, timestamp);

    CREATE TABLE IF NOT EXISTS strategies (
      id TEXT PRIMARY KEY,
      prompt TEXT NOT NULL,
      ast_json TEXT NOT NULL,
      naive_result_json TEXT NOT NULL,
      reality_result_json TEXT NOT NULL,
      diagnosis TEXT NOT NULL,
      refined_ast_json TEXT NOT NULL,
      refined_result_json TEXT NOT NULL,
      watcher_active INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS watcher_alerts (
      id TEXT PRIMARY KEY,
      strategy_id TEXT NOT NULL,
      pool_address TEXT NOT NULL,
      pool_name TEXT NOT NULL,
      reserve_usd REAL NOT NULL,
      blink_url TEXT NOT NULL,
      triggered_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS plugins (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'builtin',
      plugin_type TEXT NOT NULL DEFAULT 'connector',
      enabled INTEGER NOT NULL DEFAULT 1,
      endpoint_url TEXT,
      skill_prompt TEXT,
      tool_names_json TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_feedback (
      id TEXT PRIMARY KEY,
      message_id TEXT NOT NULL,
      user_prompt TEXT NOT NULL,
      assistant_reply TEXT NOT NULL,
      tools_used_json TEXT NOT NULL,
      rating TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS agent_feedback_msg_idx ON agent_feedback(message_id);
  `);
  // Safe additive migration for existing local DBs
  await client.execute("ALTER TABLE plugins ADD COLUMN plugin_type TEXT NOT NULL DEFAULT 'connector'").catch(() => {});
  await client.execute("ALTER TABLE plugins ADD COLUMN skill_prompt TEXT").catch(() => {});
}
