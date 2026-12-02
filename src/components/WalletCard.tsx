"use client";

import { useEffect, useState } from "react";
import { getWallets } from "@wallet-standard/app";
import { CoinGeckoAttribution } from "./CoinGeckoAttribution";
import { Skeleton } from "./Skeleton";

type StandardWallet = ReturnType<ReturnType<typeof getWallets>["get"]>[number];
import {
  ArrowDownLeft,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  LogOut,
  X,
} from "lucide-react";

interface WalletData {
  address: string;
  cluster: string;
  solBalance: number;
  solPriceUsd?: number;
  totalUsd?: number;
  tokens: Array<{ mint: string; amount: number; decimals: number }>;
  activities: Array<{ signature: string; blockTime: number | null; status: string }>;
}

interface LegacyProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  isBackpack?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string; toBase58?: () => string } }>;
  disconnect?: () => Promise<void>;
}

interface WalletOption {
  id: string;
  name: string;
  subtitle: string;
  icon: string;
  installed: boolean;
  standardWallet?: StandardWallet;
  legacyProvider?: LegacyProvider;
  installUrl: string;
}

const STORAGE_KEY = "ghostpool_connected_wallet";

const POPULAR_WALLETS: Array<Omit<WalletOption, "installed">> = [
  {
    id: "phantom",
    name: "Phantom",
    subtitle: "Instant Solana wallet",
    icon: "/wallets/phantom.svg",
    installUrl: "https://phantom.app/",
  },
  {
    id: "jupiter",
    name: "Jupiter",
    subtitle: "Seamless swaps & Blinks",
    icon: "/wallets/jupiter.svg",
    installUrl: "https://jup.ag/wallet",
  },
  {
    id: "solflare",
    name: "Solflare",
    subtitle: "Solana browser extension",
    icon: "/wallets/solflare.svg",
    installUrl: "https://solflare.com/",
  },
  {
    id: "backpack",
    name: "Backpack",
    subtitle: "xNFT & Solana wallet",
    icon: "/wallets/backpack.svg",
    installUrl: "https://backpack.app/",
  },
  {
    id: "trust",
    name: "Trust",
    subtitle: "Multi-chain browser wallet",
    icon: "/wallets/trust.svg",
    installUrl: "https://trustwallet.com/",
  },
];

function detectAllWallets(): WalletOption[] {
  if (typeof window === "undefined") return [];

  const byKey = new Map<string, WalletOption>();

  // 1. Universal Wallet Standard detection (SafePal, Phantom, Jupiter, Trust, Solflare, Backpack, OKX, etc.)
  try {
    const stdWallets = getWallets().get();
    for (const w of stdWallets) {
      const isSolana =
        w.chains.length === 0 || w.chains.some((c) => c.startsWith("solana:"));
      const hasConnect = "standard:connect" in w.features;
      if (!isSolana || !hasConnect) continue;

      const key = w.name.toLowerCase().replace(/\s+wallet$/i, "").trim();
      byKey.set(key, {
        id: key,
        name: w.name,
        subtitle: "Installed extension",
        icon: w.icon || `/wallets/${key}.svg`,
        installed: true,
        standardWallet: w,
        installUrl: "",
      });
    }
  } catch {
    // ignore if wallet-standard unavailable
  }

  // 2. Legacy window.* provider fallbacks for extensions that don't register Wallet Standard
  const win = window as unknown as Record<string, unknown>;
  const legacyChecks: Array<{
    key: string;
    name: string;
    icon: string;
    provider?: LegacyProvider;
    installUrl: string;
  }> = [
    {
      key: "phantom",
      name: "Phantom",
      icon: "/wallets/phantom.svg",
      provider: (win.phantom as { solana?: LegacyProvider } | undefined)?.solana,
      installUrl: "https://phantom.app/",
    },
    {
      key: "solflare",
      name: "Solflare",
      icon: "/wallets/solflare.svg",
      provider: win.solflare as LegacyProvider | undefined,
      installUrl: "https://solflare.com/",
    },
    {
      key: "backpack",
      name: "Backpack",
      icon: "/wallets/backpack.svg",
      provider: win.backpack as LegacyProvider | undefined,
      installUrl: "https://backpack.app/",
    },
    {
      key: "jupiter",
      name: "Jupiter",
      icon: "/wallets/jupiter.svg",
      provider: win.jupiter as LegacyProvider | undefined,
      installUrl: "https://jup.ag/wallet",
    },
    {
      key: "trust",
      name: "Trust",
      icon: "/wallets/trust.svg",
      provider: (win.trustwallet as { solana?: LegacyProvider } | undefined)?.solana,
      installUrl: "https://trustwallet.com/",
    },
    {
      key: "safepal",
      name: "SafePal",
      icon: "/wallets/trust.svg",
      provider:
        (win.safepalProvider as LegacyProvider | undefined) ||
        (win.safepal as { solana?: LegacyProvider } | undefined)?.solana,
      installUrl: "https://www.safepal.com/",
    },
    {
      key: "okx",
      name: "OKX",
      icon: "/wallets/phantom.svg",
      provider: (win.okxwallet as { solana?: LegacyProvider } | undefined)?.solana,
      installUrl: "https://www.okx.com/web3",
    },
    {
      key: "bitget",
      name: "Bitget",
      icon: "/wallets/phantom.svg",
      provider:
        (win.bitgetWallet as { solana?: LegacyProvider } | undefined)?.solana ||
        (win.bitkeep as { solana?: LegacyProvider } | undefined)?.solana,
      installUrl: "https://web3.bitget.com/",
    },
  ];

  for (const item of legacyChecks) {
    if (item.provider && !byKey.has(item.key)) {
      byKey.set(item.key, {
        id: item.key,
        name: item.name,
        subtitle: "Installed extension",
        icon: item.icon,
        installed: true,
        legacyProvider: item.provider,
        installUrl: item.installUrl,
      });
    }
  }

  // 3. Add uninstalled popular wallets for "More Wallets"
  for (const pop of POPULAR_WALLETS) {
    if (!byKey.has(pop.id)) {
      byKey.set(pop.id, { ...pop, installed: false });
    }
  }

  return Array.from(byKey.values());
}

export function WalletCard({ onClose }: { onClose: () => void }) {
  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);
  const [walletName, setWalletName] = useState<string>("Wallet");
  const [wallets, setWallets] = useState<WalletOption[]>([]);
  const [showMore, setShowMore] = useState(false);
  const [watchInput, setWatchInput] = useState("");
  const [tab, setTab] = useState<"assets" | "activity">("assets");
  const [data, setData] = useState<WalletData | null>(null);
  const [loading, setLoading] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setWallets(detectAllWallets());

    let unsubReg: (() => void) | undefined;
    let unsubUnreg: (() => void) | undefined;
    try {
      const api = getWallets();
      unsubReg = api.on("register", () => setWallets(detectAllWallets()));
      unsubUnreg = api.on("unregister", () => setWallets(detectAllWallets()));
    } catch {
      // ignore
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { address?: string; name?: string };
        if (parsed.address) {
          setConnectedAddress(parsed.address);
          setWalletName(parsed.name || "Wallet");
        }
      }
    } catch {
      // ignore
    }

    return () => {
      unsubReg?.();
      unsubUnreg?.();
    };
  }, []);

  async function fetchWalletData(address: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/wallet?address=${encodeURIComponent(address)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load wallet");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "RPC error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (connectedAddress) {
      fetchWalletData(connectedAddress);
    } else {
      setData(null);
    }
  }, [connectedAddress]);

  async function handleConnectOption(opt: WalletOption) {
    if (!opt.installed) {
      if (opt.installUrl) window.open(opt.installUrl, "_blank", "noreferrer");
      return;
    }

    setConnectingId(opt.id);
    setError(null);
    try {
      let addr = "";

      if (opt.standardWallet) {
        const connectFeature = opt.standardWallet.features["standard:connect"] as {
          connect: () => Promise<{ accounts: readonly { address: string }[] }>;
        };
        const res = await connectFeature.connect();
        addr = res.accounts?.[0]?.address || "";
      } else if (opt.legacyProvider) {
        const res = await opt.legacyProvider.connect();
        addr = res.publicKey.toBase58
          ? res.publicKey.toBase58()
          : res.publicKey.toString();
      }

      if (!addr) throw new Error("No account returned by wallet");

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ address: addr, name: opt.name })
      );
      setConnectedAddress(addr);
      setWalletName(opt.name);
      setTab("assets");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connection rejected");
    } finally {
      setConnectingId(null);
    }
  }

  function handleWatchAddress(e: React.FormEvent) {
    e.preventDefault();
    const addr = watchInput.trim();
    if (!addr) return;
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ address: addr, name: "Watch Only" })
    );
    setConnectedAddress(addr);
    setWalletName("Watch Only");
    setWatchInput("");
    setTab("assets");
  }

  async function handleDisconnect() {
    const activeOpt = wallets.find((w) => w.name === walletName);
    if (activeOpt?.standardWallet) {
      const disc = activeOpt.standardWallet.features["standard:disconnect"] as
        | { disconnect: () => Promise<void> }
        | undefined;
      await disc?.disconnect().catch(() => {});
    } else if (activeOpt?.legacyProvider?.disconnect) {
      await activeOpt.legacyProvider.disconnect().catch(() => {});
    }
    localStorage.removeItem(STORAGE_KEY);
    setConnectedAddress(null);
    setData(null);
    setError(null);
  }

  function copyAddress() {
    if (!connectedAddress) return;
    navigator.clipboard.writeText(connectedAddress);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const installedWallets = wallets.filter((w) => w.installed);
  const activeWalletObj = wallets.find((w) => w.name === walletName);
  const featured =
    installedWallets.find((w) => w.id === "phantom" || w.id === "jupiter") ||
    wallets.find((w) => w.id === "phantom") ||
    wallets[0];
  const moreWallets = wallets.filter((w) => !w.installed && w.id !== featured?.id);

  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-slate-950/35 backdrop-blur-xs lg:hidden"
      />
      <aside className="fixed inset-y-2.5 right-2.5 z-50 flex w-[min(350px,calc(100vw-20px))] shrink-0 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xl lg:sticky lg:inset-auto lg:top-3.5 lg:z-auto lg:h-[calc(100vh-28px)] lg:w-[350px] lg:shadow-xs">
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Header */}
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {connectedAddress && activeWalletObj?.icon ? (
              <div className="relative">
                <img
                  src={activeWalletObj.icon}
                  alt={walletName}
                  className="h-7 w-7 rounded-lg border border-slate-200 object-contain"
                />
                <span className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500" />
              </div>
            ) : null}
            <div className="flex flex-col">
              <div className="text-sm leading-tight font-bold tracking-tight text-slate-900">
                {connectedAddress ? walletName : "Connect"}
              </div>
              {connectedAddress && (
                <button
                  type="button"
                  onClick={copyAddress}
                  className="inline-flex items-center gap-1 font-mono text-[10px] leading-none text-slate-400 hover:text-slate-700"
                >
                  {connectedAddress.slice(0, 5)}...{connectedAddress.slice(-5)}
                  {copied ? (
                    <Check className="h-2.5 w-2.5 text-emerald-600" />
                  ) : (
                    <Copy className="h-2.5 w-2.5" />
                  )}
                </button>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onClose}
              title="Close"
              className="flex h-7 w-7 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {!connectedAddress ? (
          <div className="flex min-h-0 flex-1 flex-col justify-between overflow-y-auto pr-0.5">
            <div className="space-y-4">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700">
                  {error}
                </div>
              )}

              {/* Featured Recommended Card */}
              {featured && (
                <button
                  type="button"
                  disabled={connectingId === featured.id}
                  onClick={() => handleConnectOption(featured)}
                  className="flex w-full items-center justify-between rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-50"
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={featured.icon}
                      alt={featured.name}
                      className="h-8 w-8 rounded-xl object-contain"
                    />
                    <div>
                      <div className="text-[13px] font-semibold text-slate-900">
                        {connectingId === featured.id ? "Connecting..." : featured.name}
                      </div>
                      <div className="text-[11px] text-slate-500">{featured.subtitle}</div>
                    </div>
                  </div>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/70">
                    Recommended
                  </span>
                </button>
              )}

              {/* Installed Grid (All Wallet Standard + Legacy Extensions) */}
              {installedWallets.length > 0 && (
                <div>
                  <div className="mb-2 text-[11px] font-semibold text-slate-500">
                    Installed
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {installedWallets.map((w) => (
                      <button
                        key={w.id}
                        type="button"
                        disabled={connectingId === w.id}
                        onClick={() => handleConnectOption(w)}
                        className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200/90 bg-slate-50/60 px-2 py-3 text-center transition hover:border-slate-300 hover:bg-white"
                      >
                        <img
                          src={w.icon}
                          alt={w.name}
                          className="h-8 w-8 rounded-xl object-contain"
                        />
                        <span className="max-w-full truncate text-[11px] font-medium text-slate-800">
                          {connectingId === w.id ? "..." : w.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Collapsible More Wallets */}
              {moreWallets.length > 0 && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowMore((v) => !v)}
                    className="flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900"
                  >
                    <span>View More Wallets</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${showMore ? "rotate-180" : ""}`}
                    />
                  </button>

                  {showMore && (
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {moreWallets.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => handleConnectOption(w)}
                          className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2 py-3 text-center transition hover:border-slate-300 hover:bg-slate-50"
                        >
                          <img
                            src={w.icon}
                            alt={w.name}
                            className="h-8 w-8 rounded-xl object-contain"
                          />
                          <span className="max-w-full truncate text-[11px] font-medium text-slate-700">
                            {w.name}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Watch Address */}
            <form onSubmit={handleWatchAddress} className="mt-4 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-1 pl-3">
                <input
                  value={watchInput}
                  onChange={(e) => setWatchInput(e.target.value)}
                  placeholder="Or watch any Solana address..."
                  className="min-w-0 flex-1 bg-transparent text-xs text-slate-900 placeholder-slate-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
                >
                  Watch
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col space-y-4">
            {/* Hero Balance & Quick Actions */}
            <div className="rounded-2xl border border-slate-200/80 bg-gradient-to-br from-slate-50 via-white to-sky-50/40 p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-slate-400">Total Balance</span>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                  {data?.cluster || "mainnet-beta"}
                </span>
              </div>
              <div className="mt-1.5 text-3xl font-bold tracking-tight text-slate-900">
                {data?.totalUsd !== undefined ? (
                  `$${data.totalUsd.toFixed(2)}`
                ) : loading ? (
                  <Skeleton className="h-8 w-28" />
                ) : (
                  "$0.00"
                )}
              </div>
              <div className="mt-1 text-xs font-medium text-slate-500">
                {data ? (
                  `${data.solBalance.toFixed(4)} SOL`
                ) : loading ? (
                  <Skeleton className="h-3.5 w-20" />
                ) : (
                  "—"
                )}
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={copyAddress}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-medium text-slate-800 shadow-2xs transition hover:bg-slate-50"
                >
                  <ArrowDownLeft className="h-3.5 w-3.5 text-slate-600" />
                  {copied ? "Copied!" : "Receive"}
                </button>
                <a
                  href={`https://solscan.io/account/${connectedAddress}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-medium text-slate-800 shadow-2xs transition hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-slate-600" />
                  Solscan
                </a>
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-[11px] text-rose-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1 rounded-full border border-slate-200 bg-slate-50 p-1 text-[11px] font-medium">
              {(["assets", "activity"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTab(t)}
                  className={`rounded-full py-1.5 capitalize transition ${
                    tab === t
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto pr-0.5">
              {tab === "assets" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900">
                        <svg viewBox="0 0 24 24" className="h-4 w-4">
                          <defs>
                            <linearGradient id="solGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#9945FF" />
                              <stop offset="100%" stopColor="#14F195" />
                            </linearGradient>
                          </defs>
                          <path
                            fill="url(#solGrad)"
                            d="M5.5 15.5h11.2l1.8 2H7.3l-1.8-2zm0-4.5h13l-1.8 2H5.5l1.8-2h-1.8zm1.8-4.5h11.2l-1.8 2H5.5l1.8-2z"
                          />
                        </svg>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-slate-900">Solana</div>
                        <div className="text-[11px] text-slate-400">
                          {data ? (
                            `${data.solBalance.toFixed(4)} SOL`
                          ) : loading ? (
                            <Skeleton className="mt-0.5 h-3 w-16" />
                          ) : (
                            "—"
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold text-slate-900">
                        {data?.totalUsd !== undefined ? (
                          `$${data.totalUsd.toFixed(2)}`
                        ) : loading ? (
                          <Skeleton className="h-3.5 w-14" />
                        ) : (
                          "—"
                        )}
                      </div>
                      {data?.solPriceUsd ? (
                        <div className="text-[10px] text-slate-400">
                          @${data.solPriceUsd.toFixed(0)}
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex justify-end px-1">
                    <CoinGeckoAttribution />
                  </div>
                  {data?.tokens.map((tok) => (
                    <div
                      key={tok.mint}
                      className="flex items-center justify-between rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5 text-xs"
                    >
                      <span className="font-mono text-[11px] text-slate-600">
                        {tok.mint.slice(0, 6)}...{tok.mint.slice(-4)}
                      </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {tok.amount.toLocaleString()}
                      </span>
                    </div>
                  ))}
                  {data && data.tokens.length === 0 && (
                    <div className="rounded-xl border border-dashed border-slate-200 py-4 text-center text-[11px] text-slate-400">
                      No other SPL tokens in this wallet.
                    </div>
                  )}
                </div>
              )}

              {tab === "activity" && (
                <div className="space-y-2">
                  {data?.activities.length ? (
                    data.activities.map((act) => (
                      <a
                        key={act.signature}
                        href={`https://solscan.io/tx/${act.signature}`}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs hover:bg-slate-100"
                      >
                        <div>
                          <div className="font-mono text-[11px] text-slate-700">
                            {act.signature.slice(0, 10)}...
                          </div>
                          <div
                            className={`text-[10px] ${
                              act.status === "confirmed" ? "text-emerald-600" : "text-rose-600"
                            }`}
                          >
                            {act.status}
                          </div>
                        </div>
                        <ExternalLink className="h-3 w-3 text-slate-400" />
                      </a>
                    ))
                  ) : (
                    <div className="py-6 text-center text-[11px] text-slate-400">
                      No recent transactions.
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDisconnect}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Disconnect
            </button>
          </div>
        )}
      </div>
    </aside>
    </>
  );
}
