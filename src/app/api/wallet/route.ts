import { Connection, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { getCached } from "@/lib/cache";

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

interface TokenMeta {
  symbol: string;
  name: string;
  logoUrl: string | null;
  priceUsd: number;
}

const KNOWN_SOLANA_TOKENS: Record<string, { symbol: string; name: string }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: "USDC", name: "USD Coin" },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", name: "Tether USD" },
  So11111111111111111111111111111111111111112: { symbol: "WSOL", name: "Wrapped SOL" },
};

async function fetchTokensMeta(mints: string[]): Promise<Map<string, TokenMeta>> {
  const result = new Map<string, TokenMeta>();
  if (mints.length === 0) return result;

  const unique = Array.from(new Set(mints)).slice(0, 30);
  const cacheKey = `solana:tokens:meta:${unique.sort().join(",")}`;
  const cached = await getCached(cacheKey, 120_000, async () => {
    const entries: Array<[string, TokenMeta]> = [];
    try {
      const apiKey = process.env.COINGECKO_API_KEY;
      const base = apiKey
        ? "https://pro-api.coingecko.com/api/v3"
        : "https://api.coingecko.com/api/v3";
      const url = `${base}/onchain/networks/solana/tokens/multi/${unique.join(",")}`;
      const res = await fetch(url, {
        headers: apiKey ? { "x-cg-pro-api-key": apiKey } : undefined,
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          data?: Array<{
            attributes?: {
              address?: string;
              symbol?: string;
              name?: string;
              image_url?: string | null;
              price_usd?: string | null;
            };
          }>;
        };
        for (const item of json.data || []) {
          const attr = item.attributes;
          if (!attr?.address) continue;
          const logo =
            attr.image_url && attr.image_url !== "missing.png" ? attr.image_url : null;
          entries.push([
            attr.address,
            {
              symbol: attr.symbol || attr.address.slice(0, 4),
              name: attr.name || attr.symbol || "SPL Token",
              logoUrl: logo,
              priceUsd: attr.price_usd ? parseFloat(attr.price_usd) || 0 : 0,
            },
          ]);
        }
      }
    } catch {
      // fall back to known tokens below
    }
    return entries;
  });

  for (const [addr, meta] of cached) {
    result.set(addr, meta);
  }
  return result;
}

async function fetchSolPriceUsd(): Promise<number> {
  return getCached("sol:price:usd", 60_000, async () => {
    try {
      const apiKey = process.env.COINGECKO_API_KEY;
      const url = apiKey
        ? "https://pro-api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd"
        : "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd";
      const res = await fetch(url, {
        headers: apiKey ? { "x-cg-pro-api-key": apiKey } : undefined,
        cache: "no-store",
      });
      const json = (await res.json()) as { solana?: { usd?: number } };
      return json.solana?.usd ?? 0;
    } catch {
      return 0;
    }
  });
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const address = url.searchParams.get("address")?.trim();
    if (!address) {
      return NextResponse.json({ error: "Missing address" }, { status: 400 });
    }

    let pubkey: PublicKey;
    try {
      pubkey = new PublicKey(address);
    } catch {
      return NextResponse.json({ error: "Invalid Solana public key" }, { status: 400 });
    }

    const cluster = process.env.SOLANA_CLUSTER || "mainnet-beta";
    const payload = await getCached(`wallet:${pubkey.toBase58()}`, 15_000, async () => {
      const rpcUrl =
        process.env.SOLANA_RPC_URL ||
        clusterApiUrl(cluster === "devnet" ? "devnet" : "mainnet-beta");
      const connection = new Connection(rpcUrl, "confirmed");

      const [lamports, tokenAccounts, signatures, solPriceUsd] = await Promise.all([
        connection.getBalance(pubkey),
        connection
          .getParsedTokenAccountsByOwner(pubkey, { programId: TOKEN_PROGRAM_ID })
          .catch(() => ({ value: [] })),
        connection.getSignaturesForAddress(pubkey, { limit: 12 }).catch(() => []),
        fetchSolPriceUsd(),
      ]);

      const rawTokens = tokenAccounts.value
        .map((acc) => {
          const info = acc.account.data.parsed?.info;
          const amount = info?.tokenAmount?.uiAmount ?? 0;
          return {
            mint: String(info?.mint || ""),
            amount: Number(amount),
            decimals: Number(info?.tokenAmount?.decimals ?? 0),
          };
        })
        .filter((t) => t.amount > 0);

      const sigList = signatures.slice(0, 10).map((s) => s.signature);
      const parsedTxs = sigList.length
        ? await connection
            .getParsedTransactions(sigList, { maxSupportedTransactionVersion: 0 })
            .catch(() => [])
        : [];

      const activityMints: string[] = [];
      for (const parsed of parsedTxs) {
        if (!parsed?.meta) continue;
        for (const tb of [
          ...(parsed.meta.preTokenBalances || []),
          ...(parsed.meta.postTokenBalances || []),
        ]) {
          if (tb.owner === pubkey.toBase58() && tb.mint) {
            activityMints.push(tb.mint);
          }
        }
      }

      const metaMap = await fetchTokensMeta([
        ...rawTokens.map((t) => t.mint),
        ...activityMints,
      ]);
      const tokens = rawTokens.map((t) => {
        const meta = metaMap.get(t.mint);
        const fallback = KNOWN_SOLANA_TOKENS[t.mint];
        const priceUsd = meta?.priceUsd ?? 0;
        return {
          ...t,
          symbol: meta?.symbol || fallback?.symbol || `${t.mint.slice(0, 4)}...${t.mint.slice(-4)}`,
          name: meta?.name || fallback?.name || "Solana Token",
          logoUrl: meta?.logoUrl ?? null,
          priceUsd,
          usdValue: Math.round(t.amount * priceUsd * 100) / 100,
        };
      });

      const ownerAddr = pubkey.toBase58();
      const activities = signatures.map((s, idx) => {
        const parsed = parsedTxs[idx];
        let kind: "sent" | "received" | "swap" | "other" = "other";
        let label = "Transaction";
        let subtitle = `${s.signature.slice(0, 6)}...${s.signature.slice(-4)}`;
        let amountDelta = 0;
        let symbol = "SOL";
        let logoUrl: string | null = null;

        if (parsed?.meta && parsed.transaction?.message) {
          const keys = parsed.transaction.message.accountKeys.map((k) =>
            typeof k === "string" ? k : k.pubkey.toBase58()
          );
          const ownerIdx = keys.indexOf(ownerAddr);
          let solDelta = 0;
          if (ownerIdx >= 0) {
            const pre = parsed.meta.preBalances[ownerIdx] ?? 0;
            const post = parsed.meta.postBalances[ownerIdx] ?? 0;
            solDelta = (post - pre) / LAMPORTS_PER_SOL;
          }

          // Compute per-mint SPL token delta for this wallet
          const mintDeltas = new Map<string, number>();
          for (const tb of parsed.meta.preTokenBalances || []) {
            if (tb.owner === ownerAddr && tb.mint) {
              mintDeltas.set(tb.mint, -(tb.uiTokenAmount?.uiAmount ?? 0));
            }
          }
          for (const tb of parsed.meta.postTokenBalances || []) {
            if (tb.owner === ownerAddr && tb.mint) {
              mintDeltas.set(
                tb.mint,
                (mintDeltas.get(tb.mint) ?? 0) + (tb.uiTokenAmount?.uiAmount ?? 0)
              );
            }
          }
          const primaryToken = Array.from(mintDeltas.entries()).find(
            ([, d]) => Math.abs(d) > 0.000001
          );

          const hasJupiter = keys.some((k) => k.startsWith("JUP6") || k.startsWith("JUP4"));
          const hasRaydium = keys.includes("675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8");
          const hasOrca = keys.includes("whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc");
          const hasPump = keys.includes("6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P");

          // Find counterparty from parsed system/token instructions or account keys
          let counterparty = "";
          for (const ix of parsed.transaction.message.instructions) {
            if ("parsed" in ix && ix.parsed && typeof ix.parsed === "object") {
              const info = (ix.parsed as { info?: Record<string, unknown> }).info;
              if (info) {
                const src = typeof info.source === "string" ? info.source : "";
                const dst = typeof info.destination === "string" ? info.destination : "";
                if (src === ownerAddr && dst && dst !== ownerAddr) counterparty = dst;
                else if (dst === ownerAddr && src && src !== ownerAddr) counterparty = src;
                else if (!counterparty && dst && dst !== ownerAddr) counterparty = dst;
              }
            }
          }
          const shortCounterparty = counterparty
            ? `${counterparty.slice(0, 4)}...${counterparty.slice(-4)}`
            : "";

          if (hasJupiter || hasRaydium || hasOrca || hasPump) {
            kind = "swap";
            label = "Swapped";
            subtitle = hasJupiter
              ? "Jupiter"
              : hasOrca
              ? "Orca"
              : hasRaydium
              ? "Raydium"
              : "Pump.fun";
            if (primaryToken) {
              const [mint, tokDelta] = primaryToken;
              const m = metaMap.get(mint);
              const fb = KNOWN_SOLANA_TOKENS[mint];
              amountDelta = tokDelta;
              symbol = m?.symbol || fb?.symbol || mint.slice(0, 4);
              logoUrl = m?.logoUrl ?? null;
            } else {
              amountDelta = solDelta;
              symbol = "SOL";
            }
          } else if (primaryToken) {
            const [mint, tokDelta] = primaryToken;
            const m = metaMap.get(mint);
            const fb = KNOWN_SOLANA_TOKENS[mint];
            amountDelta = tokDelta;
            symbol = m?.symbol || fb?.symbol || mint.slice(0, 4);
            logoUrl = m?.logoUrl ?? null;
            if (tokDelta > 0) {
              kind = "received";
              label = "Received";
              subtitle = shortCounterparty ? `From ${shortCounterparty}` : subtitle;
            } else {
              kind = "sent";
              label = "Sent";
              subtitle = shortCounterparty ? `To ${shortCounterparty}` : subtitle;
            }
          } else if (solDelta > 0.0001) {
            kind = "received";
            label = "Received";
            amountDelta = solDelta;
            symbol = "SOL";
            subtitle = shortCounterparty ? `From ${shortCounterparty}` : subtitle;
          } else if (solDelta < -0.0001) {
            kind = "sent";
            label = "Sent";
            amountDelta = solDelta;
            symbol = "SOL";
            subtitle = shortCounterparty ? `To ${shortCounterparty}` : subtitle;
          }
        }

        return {
          signature: s.signature,
          blockTime: s.blockTime ?? null,
          status: s.err ? "failed" : "confirmed",
          kind,
          label,
          subtitle,
          amountDelta: Math.round(amountDelta * 100000) / 100000,
          symbol,
          logoUrl,
        };
      });

      const solBalance = lamports / LAMPORTS_PER_SOL;
      const tokensUsd = tokens.reduce((sum, t) => sum + t.usdValue, 0);
      return {
        address: pubkey.toBase58(),
        cluster,
        solBalance,
        solPriceUsd,
        totalUsd: Math.round((solBalance * solPriceUsd + tokensUsd) * 100) / 100,
        tokens,
        activities,
      };
    });

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, max-age=15",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch wallet";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
