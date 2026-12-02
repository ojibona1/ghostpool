"use client";

import { getWallets } from "@wallet-standard/app";
import { VersionedTransaction } from "@solana/web3.js";

export const WALLET_STORAGE_KEY = "ghostpool_connected_wallet";

export interface ConnectedWalletInfo {
  address: string;
  name: string;
}

export function getStoredWallet(): ConnectedWalletInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(WALLET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { address?: string; name?: string };
    if (!parsed.address) return null;
    return { address: parsed.address, name: parsed.name || "Wallet" };
  } catch {
    return null;
  }
}

function bytesToBase58(bytes: Uint8Array): string {
  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let num = BigInt(0);
  for (const byte of bytes) {
    num = num * BigInt(256) + BigInt(byte);
  }
  let out = "";
  while (num > 0) {
    out = alphabet[Number(num % BigInt(58))] + out;
    num = num / BigInt(58);
  }
  for (const byte of bytes) {
    if (byte === 0) out = "1" + out;
    else break;
  }
  return out;
}

async function broadcastSignedBytes(signedBytes: Uint8Array): Promise<string> {
  const b64 = btoa(String.fromCharCode(...signedBytes));
  const res = await fetch("/api/wallet/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ signedTransaction: b64 }),
  });
  const json = await res.json();
  if (!res.ok || !json.signature) {
    throw new Error(json.error || "Failed to broadcast signed transaction");
  }
  return json.signature as string;
}

function isUserRejection(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: number; message?: string };
  if (e.code === 4001) return true;
  const msg = (e.message || "").toLowerCase();
  return (
    msg.includes("reject") ||
    msg.includes("declined") ||
    msg.includes("cancel") ||
    msg.includes("denied")
  );
}

/**
 * Signs and sends a base64-encoded Solana VersionedTransaction using Wallet Standard
 * (signAndSendTransaction or signTransaction + RPC broadcast) or legacy providers.
 */
export async function signAndSendBlinkTransaction(
  base64Tx: string,
  walletName: string
): Promise<string> {
  const txBytes = Uint8Array.from(atob(base64Tx), (c) => c.charCodeAt(0));
  let lastError: unknown = null;

  // 1. Wallet Standard (SafePal, Phantom, Jupiter, Trust, Solflare, Backpack, etc.)
  const stdWallets = getWallets().get();
  const match = stdWallets.find(
    (w) => w.name.toLowerCase() === walletName.toLowerCase()
  );

  if (match) {
    let account = match.accounts[0];
    if (!account && "standard:connect" in match.features) {
      const connectFeat = match.features["standard:connect"] as {
        connect: () => Promise<{ accounts: readonly (typeof account)[] }>;
      };
      const connRes = await connectFeat.connect();
      account = connRes.accounts?.[0];
    }

    if (account && "solana:signAndSendTransaction" in match.features) {
      try {
        const feature = match.features["solana:signAndSendTransaction"] as {
          signAndSendTransaction: (input: {
            transaction: Uint8Array;
            account: typeof account;
            chain: string;
          }) => Promise<readonly { signature: Uint8Array }[]>;
        };
        const [res] = await feature.signAndSendTransaction({
          transaction: txBytes,
          account,
          chain: "solana:mainnet",
        });
        return bytesToBase58(res.signature);
      } catch (err) {
        if (isUserRejection(err)) throw err;
        lastError = err;
      }
    }

    if (account && "solana:signTransaction" in match.features) {
      try {
        const feature = match.features["solana:signTransaction"] as {
          signTransaction: (input: {
            transaction: Uint8Array;
            account: typeof account;
            chain: string;
          }) => Promise<readonly { signedTransaction: Uint8Array }[]>;
        };
        const [res] = await feature.signTransaction({
          transaction: txBytes,
          account,
          chain: "solana:mainnet",
        });
        return await broadcastSignedBytes(res.signedTransaction);
      } catch (err) {
        if (isUserRejection(err)) throw err;
        lastError = err;
      }
    }
  }

  // 2. Legacy window.* provider fallback with real VersionedTransaction instance
  // (Handles wallets like SafePal whose Wallet Standard adapter rejects raw Uint8Array)
  const win = window as unknown as Record<string, unknown>;
  type SignerProvider = {
    publicKey?: unknown;
    connect?: () => Promise<unknown>;
    signAndSendTransaction?: (tx: VersionedTransaction) => Promise<{ signature: string }>;
    signTransaction?: (tx: VersionedTransaction) => Promise<VersionedTransaction>;
  };
  const candidates: Array<SignerProvider | undefined> = [
    win.safepalProvider as SignerProvider | undefined,
    (win.safepal as { solana?: SignerProvider } | undefined)?.solana,
    win.safepal as SignerProvider | undefined,
    (win.phantom as { solana?: SignerProvider } | undefined)?.solana,
    win.solflare as SignerProvider | undefined,
    win.jupiter as SignerProvider | undefined,
    win.solana as SignerProvider | undefined,
  ];

  const vtx = VersionedTransaction.deserialize(txBytes);
  for (const provider of candidates) {
    if (!provider) continue;
    if (!provider.publicKey && provider.connect) {
      await provider.connect().catch(() => {});
    }
    if (provider.signAndSendTransaction) {
      try {
        const { signature } = await provider.signAndSendTransaction(vtx);
        return signature;
      } catch (err) {
        if (isUserRejection(err)) throw err;
        lastError = err;
      }
    }
    if (provider.signTransaction) {
      try {
        const signed = await provider.signTransaction(vtx);
        return await broadcastSignedBytes(signed.serialize());
      } catch (err) {
        if (isUserRejection(err)) throw err;
        lastError = err;
      }
    }
  }

  if (lastError instanceof Error) throw lastError;
  throw new Error(
    `Connected wallet "${walletName}" could not sign. Reconnect or use dial.to.`
  );
}
