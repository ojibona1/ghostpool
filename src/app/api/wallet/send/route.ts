import { Connection, clusterApiUrl } from "@solana/web3.js";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { signedTransaction } = (await req.json()) as { signedTransaction?: string };
    if (!signedTransaction) {
      return NextResponse.json({ error: "Missing signedTransaction" }, { status: 400 });
    }

    const cluster = process.env.SOLANA_CLUSTER || "mainnet-beta";
    const rpcUrl =
      process.env.SOLANA_RPC_URL ||
      clusterApiUrl(cluster === "devnet" ? "devnet" : "mainnet-beta");
    const connection = new Connection(rpcUrl, "confirmed");

    const rawBytes = Buffer.from(signedTransaction, "base64");
    const signature = await connection.sendRawTransaction(rawBytes, {
      skipPreflight: false,
      maxRetries: 3,
    });

    return NextResponse.json({ signature });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Broadcast failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
