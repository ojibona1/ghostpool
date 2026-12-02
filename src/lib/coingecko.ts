const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";

export interface ParsedPool {
  address: string;
  network: string;
  name: string;
  dex: string;
  baseTokenAddress: string;
  quoteTokenAddress: string;
  poolCreatedAt: number;
  reserveUsd: number;
}

export interface ParsedCandle {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface ParsedLiquidityEvent {
  txHash: string;
  blockNumber: number;
  timestamp: number;
  kind: "add" | "remove";
  volumeUsd: number;
  txFromAddress: string;
}

export interface ParsedTrade {
  txHash: string;
  timestamp: number;
  kind: "buy" | "sell";
  priceUsd: number;
  volumeUsd: number;
  txFromAddress: string;
}

/** Strips network prefix such as "solana_" from CoinGecko relationship IDs. */
export function stripNetworkPrefix(id: string | undefined, network = "solana"): string {
  if (!id) return "";
  const prefix = `${network}_`;
  return id.startsWith(prefix) ? id.slice(prefix.length) : id;
}

/** Converts CoinGecko [ts, o, h, l, c, v] arrays into chronological ascending candles. */
export function parseOhlcvList(rawList: number[][]): ParsedCandle[] {
  return rawList
    .map(([timestamp, open, high, low, close, volumeUsd]) => ({
      timestamp,
      open,
      high,
      low,
      close,
      volumeUsd,
    }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

/** Simple sliding-window rate limiter capped at 450 req/min (below Analyst 500/min). */
class RateLimiter {
  private timestamps: number[] = [];
  constructor(private readonly maxPerMinute = 450) {}

  async waitForSlot(): Promise<void> {
    const now = Date.now();
    this.timestamps = this.timestamps.filter((t) => now - t < 60_000);
    if (this.timestamps.length >= this.maxPerMinute) {
      const oldest = this.timestamps[0];
      const waitMs = 60_000 - (now - oldest) + 50;
      await new Promise((r) => setTimeout(r, waitMs));
    }
    this.timestamps.push(Date.now());
  }
}

const limiter = new RateLimiter(450);

async function cgFetch<T>(path: string, attempt = 0): Promise<T> {
  const apiKey = process.env.COINGECKO_API_KEY;
  if (!apiKey) {
    throw new Error("COINGECKO_API_KEY is not set in environment");
  }

  await limiter.waitForSlot();

  const res = await fetch(`${COINGECKO_PRO_BASE}${path}`, {
    headers: {
      "x-cg-pro-api-key": apiKey,
      Accept: "application/json",
    },
    cache: "no-store",
  });

  if (res.status === 429 && attempt < 4) {
    const backoffMs = 1500 * Math.pow(2, attempt);
    await new Promise((r) => setTimeout(r, backoffMs));
    return cgFetch<T>(path, attempt + 1);
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`CoinGecko API ${res.status} on ${path}: ${body.slice(0, 200)}`);
  }

  return (await res.json()) as T;
}

interface RawPoolItem {
  id: string;
  attributes: {
    address: string;
    name: string;
    pool_created_at: string;
    reserve_in_usd: string;
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

function mapRawPool(item: RawPoolItem): ParsedPool {
  const a = item.attributes;
  return {
    address: a.address,
    network: "solana",
    name: a.name || "UNKNOWN / SOL",
    dex: item.relationships?.dex?.data?.id || "unknown",
    baseTokenAddress: stripNetworkPrefix(item.relationships?.base_token?.data?.id),
    quoteTokenAddress: stripNetworkPrefix(item.relationships?.quote_token?.data?.id),
    poolCreatedAt: Math.floor(new Date(a.pool_created_at).getTime() / 1000) || Math.floor(Date.now() / 1000),
    reserveUsd: parseFloat(a.reserve_in_usd || "0") || 0,
  };
}

export async function fetchNewSolanaPools(page = 1): Promise<ParsedPool[]> {
  const json = await cgFetch<{ data: RawPoolItem[] }>(
    `/onchain/networks/solana/new_pools?page=${page}`
  );
  return (json.data || []).map(mapRawPool);
}

export async function fetchPoolsMegafilter(params: {
  page?: number;
  reserveUsdMin?: number;
  sort?: string;
} = {}): Promise<ParsedPool[]> {
  const qs = new URLSearchParams({
    networks: "solana",
    page: String(params.page ?? 1),
    sort: params.sort ?? "h24_volume_usd_desc",
  });
  if (params.reserveUsdMin !== undefined) {
    qs.set("reserve_in_usd_min", String(params.reserveUsdMin));
  }
  const json = await cgFetch<{ data: RawPoolItem[] }>(`/onchain/pools/megafilter?${qs.toString()}`);
  return (json.data || []).map(mapRawPool);
}

export async function fetchPoolOhlcv(
  poolAddress: string,
  timeframe: "minute" | "hour" | "day" = "hour",
  limit = 168
): Promise<ParsedCandle[]> {
  const json = await cgFetch<{
    data?: { attributes?: { ohlcv_list?: number[][] } };
  }>(
    `/onchain/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}?limit=${limit}&include_empty_intervals=false`
  );
  const raw = json.data?.attributes?.ohlcv_list || [];
  return parseOhlcvList(raw);
}

interface RawLiquidityEventItem {
  attributes: {
    block_number: number;
    tx_hash: string;
    tx_from_address: string;
    block_timestamp: string;
    kind: "add" | "remove";
    volume_in_usd: string;
  };
}

export async function fetchPoolLiquidityEvents(
  poolAddress: string,
  maxPages = 2
): Promise<ParsedLiquidityEvent[]> {
  const results: ParsedLiquidityEvent[] = [];
  let cursor: string | undefined;

  for (let p = 0; p < maxPages; p++) {
    const qs = cursor ? `?cursor=${encodeURIComponent(cursor)}` : "";
    const json = await cgFetch<{
      data?: RawLiquidityEventItem[];
      meta?: { next_cursor?: string | null };
    }>(`/onchain/networks/solana/pools/${poolAddress}/liquidity_events${qs}`);

    for (const item of json.data || []) {
      const a = item.attributes;
      results.push({
        txHash: a.tx_hash,
        blockNumber: a.block_number,
        timestamp: Math.floor(new Date(a.block_timestamp).getTime() / 1000),
        kind: a.kind,
        volumeUsd: parseFloat(a.volume_in_usd || "0") || 0,
        txFromAddress: a.tx_from_address,
      });
    }

    cursor = json.meta?.next_cursor ?? undefined;
    if (!cursor) break;
  }

  return results;
}

interface RawTradeItem {
  attributes: {
    tx_hash: string;
    tx_from_address: string;
    block_timestamp: string;
    kind: "buy" | "sell";
    price_to_in_usd?: string;
    price_from_in_usd?: string;
    volume_in_usd: string;
  };
}

export async function fetchPoolTrades(poolAddress: string): Promise<ParsedTrade[]> {
  const json = await cgFetch<{ data?: RawTradeItem[] }>(
    `/onchain/networks/solana/pools/${poolAddress}/trades`
  );
  return (json.data || []).map((item) => {
    const a = item.attributes;
    return {
      txHash: a.tx_hash,
      timestamp: Math.floor(new Date(a.block_timestamp).getTime() / 1000),
      kind: a.kind,
      priceUsd: parseFloat(a.price_to_in_usd || a.price_from_in_usd || "0") || 0,
      volumeUsd: parseFloat(a.volume_in_usd || "0") || 0,
      txFromAddress: a.tx_from_address,
    };
  });
}
