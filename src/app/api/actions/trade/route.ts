import {
  type ActionError,
  type ActionGetResponse,
  type ActionPostRequest,
  type ActionPostResponse,
  createActionHeaders,
} from "@solana/actions";
import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  clusterApiUrl,
} from "@solana/web3.js";
import { eq } from "drizzle-orm";
import { db, ensureSchema } from "@/db";
import { pools } from "@/db/schema";

const headers = createActionHeaders();
const WSOL_MINT = "So11111111111111111111111111111111111111112";

export const OPTIONS = async () => {
  return new Response(null, { status: 204, headers });
};

export const GET = async (req: Request) => {
  try {
    await ensureSchema();
    const url = new URL(req.url);
    const poolAddress = url.searchParams.get("pool") || "";

    const pool = poolAddress
      ? await db.query.pools.findFirst({ where: eq(pools.address, poolAddress) })
      : await db.query.pools.findFirst({ where: eq(pools.status, "active") });

    if (!pool) {
      return Response.json({ message: "Pool not found" } satisfies ActionError, {
        status: 404,
        headers,
      });
    }

    const baseHref = `/api/actions/trade?pool=${encodeURIComponent(pool.address)}`;
    const payload: ActionGetResponse = {
      type: "action",
      icon: new URL("/ghostpool-icon.svg", url.origin).toString(),
      title: `GhostPool Signal: ${pool.name}`,
      description: `DEX: ${pool.dex} | Reserve: $${Math.round(pool.latestReserveUsd).toLocaleString()} | Status: ${pool.status.toUpperCase()} (Survivorship-Verified)`,
      label: "Execute Swap",
      links: {
        actions: [
          { type: "transaction", label: "Buy 0.1 SOL", href: `${baseHref}&amount=0.1` },
          { type: "transaction", label: "Buy 0.5 SOL", href: `${baseHref}&amount=0.5` },
          {
            type: "transaction",
            label: "Custom SOL",
            href: `${baseHref}&amount={amount}`,
            parameters: [
              { name: "amount", label: "Amount in SOL", required: true },
            ],
          },
        ],
      },
    };

    return Response.json(payload, { headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load Blink";
    return Response.json({ message } satisfies ActionError, { status: 400, headers });
  }
};

export const POST = async (req: Request) => {
  try {
    await ensureSchema();
    const url = new URL(req.url);
    const poolAddress = url.searchParams.get("pool") || "";
    const amountSol = parseFloat(url.searchParams.get("amount") || "0.1");

    if (isNaN(amountSol) || amountSol <= 0 || amountSol > 100) {
      return Response.json({ message: "Invalid SOL amount" } satisfies ActionError, {
        status: 400,
        headers,
      });
    }

    const body: ActionPostRequest = await req.json();
    let userPubkey: PublicKey;
    try {
      userPubkey = new PublicKey(body.account);
    } catch {
      return Response.json({ message: "Invalid Solana account" } satisfies ActionError, {
        status: 400,
        headers,
      });
    }

    const pool = poolAddress
      ? await db.query.pools.findFirst({ where: eq(pools.address, poolAddress) })
      : await db.query.pools.findFirst({ where: eq(pools.status, "active") });

    if (!pool) {
      return Response.json({ message: "Pool not found" } satisfies ActionError, {
        status: 404,
        headers,
      });
    }

    const cluster = process.env.SOLANA_CLUSTER || "mainnet-beta";
    const inputMintParam = url.searchParams.get("inputMint")?.trim();
    const outputMintParam = url.searchParams.get("outputMint")?.trim();

    const defaultInput = WSOL_MINT;
    const defaultOutput =
      pool.baseTokenAddress !== WSOL_MINT ? pool.baseTokenAddress : pool.quoteTokenAddress;

    const inputMint = inputMintParam || defaultInput;
    const outputMint = outputMintParam || defaultOutput;

    // Use 9 decimals for SOL, 6 decimals as standard SPL default when selling non-SOL tokens
    const decimals = inputMint === WSOL_MINT ? 9 : 6;
    const rawAmount = Math.round(amountSol * Math.pow(10, decimals));

    // Mainnet-beta: build live Jupiter v1 swap transaction
    if (cluster === "mainnet-beta" && inputMint !== outputMint) {
      const quoteUrl =
        `https://lite-api.jup.ag/swap/v1/quote?inputMint=${inputMint}` +
        `&outputMint=${outputMint}&amount=${rawAmount}&slippageBps=150`;
      const quoteRes = await fetch(quoteUrl);
      const quoteJson = await quoteRes.json();

      if (!quoteRes.ok || quoteJson.error) {
        throw new Error(quoteJson.error || "Jupiter quote failed");
      }

      const swapRes = await fetch("https://lite-api.jup.ag/swap/v1/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteResponse: quoteJson,
          userPublicKey: userPubkey.toBase58(),
          wrapAndUnwrapSol: true,
          dynamicComputeUnitLimit: true,
        }),
      });
      const swapJson = await swapRes.json();

      if (!swapRes.ok || !swapJson.swapTransaction) {
        throw new Error(swapJson.error || "Jupiter swap transaction build failed");
      }

      // Return Jupiter's base64 VersionedTransaction directly to avoid ALT decompile errors
      const payload: ActionPostResponse = {
        type: "transaction",
        transaction: swapJson.swapTransaction,
        message: `Swap ${amountSol} SOL into ${pool.name} via Jupiter v6`,
      };
      return Response.json(payload, { headers });
    }

    // Fallback (devnet or identical mints): always build a VersionedTransaction
    const rpcUrl = process.env.SOLANA_RPC_URL || clusterApiUrl("devnet");
    const connection = new Connection(rpcUrl, "confirmed");
    const { blockhash } = await connection.getLatestBlockhash();
    const messageV0 = new TransactionMessage({
      payerKey: userPubkey,
      recentBlockhash: blockhash,
      instructions: [
        SystemProgram.transfer({
          fromPubkey: userPubkey,
          toPubkey: userPubkey,
          lamports: Math.min(Math.round(amountSol * LAMPORTS_PER_SOL), 1_000_000),
        }),
      ],
    }).compileToV0Message();
    const vtx = new VersionedTransaction(messageV0);
    const serialized = Buffer.from(vtx.serialize()).toString("base64");

    const payload: ActionPostResponse = {
      type: "transaction",
      transaction: serialized,
      message: `GhostPool signal verified for ${pool.name} (${amountSol} SOL)`,
    };

    return Response.json(payload, { headers });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Action execution failed";
    return Response.json({ message } satisfies ActionError, { status: 400, headers });
  }
};
