import { Connection, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { getCached } from "@/lib/cache";

const TOKEN_PROGRAM_ID = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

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

      const tokens = tokenAccounts.value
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

      const activities = signatures.map((s) => ({
        signature: s.signature,
        blockTime: s.blockTime ?? null,
        status: s.err ? "failed" : "confirmed",
      }));

      const solBalance = lamports / LAMPORTS_PER_SOL;
      return {
        address: pubkey.toBase58(),
        cluster,
        solBalance,
        solPriceUsd,
        totalUsd: Math.round(solBalance * solPriceUsd * 100) / 100,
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
