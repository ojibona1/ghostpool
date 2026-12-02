import { Connection, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { NextResponse } from "next/server";
import { getCached } from "@/lib/cache";

const WSOL_MINT = "So11111111111111111111111111111111111111112";
const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const USDT_MINT = "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB";

const decimalsCache = new Map<string, number>([
  [WSOL_MINT, 9],
  [USDC_MINT, 6],
  [USDT_MINT, 6],
]);

async function getMintDecimals(mint: string): Promise<number> {
  const cached = decimalsCache.get(mint);
  if (cached !== undefined) return cached;
  try {
    const rpcUrl = process.env.SOLANA_RPC_URL || clusterApiUrl("mainnet-beta");
    const connection = new Connection(rpcUrl, "confirmed");
    const info = await connection.getParsedAccountInfo(new PublicKey(mint));
    const parsed = info.value?.data as { parsed?: { info?: { decimals?: number } } } | undefined;
    const dec = parsed?.parsed?.info?.decimals;
    if (typeof dec === "number") {
      decimalsCache.set(mint, dec);
      return dec;
    }
  } catch {
    // fallback below
  }
  return 6;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const inputMint = url.searchParams.get("inputMint")?.trim();
    const outputMint = url.searchParams.get("outputMint")?.trim();
    const amount = parseFloat(url.searchParams.get("amount") || "0");

    if (!inputMint || !outputMint || inputMint === outputMint || isNaN(amount) || amount <= 0) {
      return NextResponse.json({ estimatedOut: null });
    }

    const [inDec, outDec] = await Promise.all([
      getMintDecimals(inputMint),
      getMintDecimals(outputMint),
    ]);
    const rawIn = Math.round(amount * Math.pow(10, inDec));

    const result = await getCached(
      `quote:${inputMint}:${outputMint}:${rawIn}`,
      5_000,
      async () => {
        const res = await fetch(
          `https://lite-api.jup.ag/swap/v1/quote?inputMint=${inputMint}&outputMint=${outputMint}&amount=${rawIn}&slippageBps=150`,
          { cache: "no-store" }
        );
        const json = await res.json();

        if (!res.ok || !json.outAmount) {
          return { estimatedOut: null, error: json.error || "No route" };
        }

        const outNum = Number(json.outAmount) / Math.pow(10, outDec);
        const priceImpactPct = json.priceImpactPct ? Number(json.priceImpactPct) * 100 : null;

        return {
          estimatedOut: outNum,
          priceImpactPct,
        };
      }
    );

    return NextResponse.json(result, {
      headers: { "Cache-Control": "public, max-age=5" },
    });
  } catch {
    return NextResponse.json({ estimatedOut: null });
  }
}
