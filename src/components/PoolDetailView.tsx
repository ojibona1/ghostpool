"use client";

import { useEffect, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  createChart,
  type UTCTimestamp,
} from "lightweight-charts";
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  Copy,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import { getStoredWallet, signAndSendBlinkTransaction } from "@/lib/client-wallet";
import { CoinGeckoAttribution } from "./CoinGeckoAttribution";
import { Skeleton } from "./Skeleton";

interface PoolDetailData {
  pool: {
    address: string;
    name: string;
    dex: string;
    baseTokenAddress: string;
    quoteTokenAddress: string;
    poolCreatedAt: number;
    initialReserveUsd: number;
    latestReserveUsd: number;
    status: "active" | "dead" | "rugged";
    diedAt: number | null;
  };
  candles: Array<{
    timestamp: number;
    open: number;
    high: number;
    low: number;
    close: number;
    volumeUsd: number;
  }>;
  events: Array<{
    txHash: string;
    timestamp: number;
    kind: "add" | "remove";
    volumeUsd: number;
    txFromAddress: string;
  }>;
  trades: Array<{
    txHash: string;
    timestamp: number;
    kind: "buy" | "sell";
    priceUsd: number;
    volumeUsd: number;
    txFromAddress: string;
  }>;
}

function formatPrice(val: number): string {
  if (val === 0) return "$0.00";
  if (val < 0.0001) return `$${val.toExponential(3)}`;
  if (val < 1) return `$${val.toFixed(6)}`;
  return `$${val.toFixed(2)}`;
}

function formatAge(createdSec: number): string {
  const diffH = Math.max(1, Math.floor((Date.now() / 1000 - createdSec) / 3600));
  if (diffH < 24) return `${diffH}h`;
  return `${Math.floor(diffH / 24)}d ${diffH % 24}h`;
}

export function PoolDetailView({
  address,
  onBack,
  onAskGhost,
}: {
  address: string;
  onBack: () => void;
  onAskGhost: (prompt: string) => void;
}) {
  const [detail, setDetail] = useState<PoolDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<"24h" | "72h" | "all">("all");
  const [tableTab, setTableTab] = useState<"trades" | "events">("trades");
  const [tradesPage, setTradesPage] = useState(1);
  const [eventsPage, setEventsPage] = useState(1);
  const DETAIL_PAGE_SIZE = 10;
  const [copied, setCopied] = useState(false);
  const [swapAmount, setSwapAmount] = useState("0.1");
  const [isReversed, setIsReversed] = useState(false);
  const [quoteOut, setQuoteOut] = useState<number | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [pendingSwapAmt, setPendingSwapAmt] = useState<string | null>(null);
  const [swappingAmt, setSwappingAmt] = useState<string | null>(null);
  const [swapTxSig, setSwapTxSig] = useState<string | null>(null);
  const [swapErr, setSwapErr] = useState<string | null>(null);
  const [hoverOhlc, setHoverOhlc] = useState<{
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  } | null>(null);

  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLoading(true);
    setTradesPage(1);
    setEventsPage(1);
    fetch(`/api/pools/${encodeURIComponent(address)}`)
      .then((r) => r.json())
      .then((json) => {
        if (json.pool) setDetail(json);
      })
      .finally(() => setLoading(false));
  }, [address]);

  useEffect(() => {
    const amt = parseFloat(swapAmount);
    if (!detail || isNaN(amt) || amt <= 0) {
      setQuoteOut(null);
      return;
    }

    const wsol = "So11111111111111111111111111111111111111112";
    const baseIsSol = detail.pool.baseTokenAddress === wsol;
    const primIn = baseIsSol ? detail.pool.baseTokenAddress : detail.pool.quoteTokenAddress;
    const primOut = baseIsSol ? detail.pool.quoteTokenAddress : detail.pool.baseTokenAddress;
    const qIn = isReversed ? primOut : primIn;
    const qOut = isReversed ? primIn : primOut;

    const timer = setTimeout(() => {
      setQuoteLoading(true);
      fetch(
        `/api/actions/quote?inputMint=${encodeURIComponent(qIn)}&outputMint=${encodeURIComponent(qOut)}&amount=${amt}`
      )
        .then((r) => r.json())
        .then((json) => {
          setQuoteOut(typeof json.estimatedOut === "number" ? json.estimatedOut : null);
        })
        .catch(() => setQuoteOut(null))
        .finally(() => setQuoteLoading(false));
    }, 300);

    return () => clearTimeout(timer);
  }, [detail, swapAmount, isReversed]);

  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container || !detail || detail.candles.length === 0) return;

    const sliceCount = range === "24h" ? 24 : range === "72h" ? 72 : detail.candles.length;
    const visible = detail.candles.slice(-sliceCount);
    const isDark = document.documentElement.classList.contains("dark");

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: isDark ? "#12161c" : "#ffffff" },
        textColor: isDark ? "#8b94a3" : "#64748b",
        fontFamily: "inherit",
      },
      grid: {
        vertLines: { color: isDark ? "#1f2631" : "#f1f5f9" },
        horzLines: { color: isDark ? "#1f2631" : "#f1f5f9" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: isDark ? "#4b5563" : "#94a3b8",
          labelBackgroundColor: isDark ? "#f9fafb" : "#0f172a",
        },
        horzLine: {
          color: isDark ? "#4b5563" : "#94a3b8",
          labelBackgroundColor: isDark ? "#f9fafb" : "#0f172a",
        },
      },
      rightPriceScale: {
        borderColor: isDark ? "#232a35" : "#e2e8f0",
        scaleMargins: { top: 0.15, bottom: 0.25 },
      },
      timeScale: {
        borderColor: isDark ? "#232a35" : "#e2e8f0",
        timeVisible: true,
        secondsVisible: false,
        barSpacing: 10,
        minBarSpacing: 4,
        rightOffset: 6,
      },
      width: container.clientWidth,
      height: 460,
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10b981",
      downColor: "#f43f5e",
      borderVisible: false,
      wickUpColor: "#10b981",
      wickDownColor: "#f43f5e",
      priceFormat: {
        type: "price",
        precision: visible[0].close < 0.01 ? 8 : 4,
        minMove: visible[0].close < 0.01 ? 0.00000001 : 0.0001,
      },
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });

    candleSeries.setData(
      visible.map((c) => ({
        time: c.timestamp as UTCTimestamp,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    volumeSeries.setData(
      visible.map((c) => ({
        time: c.timestamp as UTCTimestamp,
        value: c.volumeUsd,
        color: c.close >= c.open ? "rgba(16, 185, 129, 0.28)" : "rgba(244, 63, 94, 0.28)",
      }))
    );

    if (visible.length > 50) {
      chart.timeScale().fitContent();
    } else {
      chart.timeScale().scrollToRealTime();
    }

    const candleByTs = new Map(visible.map((c) => [c.timestamp, c]));
    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverOhlc(null);
        return;
      }
      const match = candleByTs.get(Number(param.time));
      if (match) {
        setHoverOhlc({
          open: match.open,
          high: match.high,
          low: match.low,
          close: match.close,
          volume: match.volumeUsd,
        });
      }
    });

    const ro = new ResizeObserver(() => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    });
    ro.observe(container);

    const mo = new MutationObserver(() => {
      const darkNow = document.documentElement.classList.contains("dark");
      chart.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: darkNow ? "#12161c" : "#ffffff" },
          textColor: darkNow ? "#8b94a3" : "#64748b",
        },
        grid: {
          vertLines: { color: darkNow ? "#1f2631" : "#f1f5f9" },
          horzLines: { color: darkNow ? "#1f2631" : "#f1f5f9" },
        },
        rightPriceScale: { borderColor: darkNow ? "#232a35" : "#e2e8f0" },
        timeScale: { borderColor: darkNow ? "#232a35" : "#e2e8f0" },
      });
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      mo.disconnect();
      ro.disconnect();
      chart.remove();
    };
  }, [detail, range]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-3.5 w-64" />
          </div>
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
        <div className="grid gap-4 lg:grid-cols-[1fr_308px]">
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-6 w-32 rounded-full" />
              </div>
              <Skeleton className="h-[320px] w-full rounded-xl" />
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <Skeleton className="mb-3 h-4 w-36" />
              <div className="space-y-2">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-5/6" />
              </div>
            </div>
          </div>
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <Skeleton className="mb-3 h-4 w-28" />
              <div className="grid grid-cols-2 gap-3">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
              <Skeleton className="mb-3 h-4 w-24" />
              <Skeleton className="mb-2.5 h-20 w-full rounded-xl" />
              <Skeleton className="mb-3 h-16 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-full" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-xs">
        <p className="text-sm text-slate-600">Pool not found.</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-3 rounded-full bg-slate-900 px-4 py-1.5 text-xs font-medium text-white"
        >
          Back
        </button>
      </div>
    );
  }

  const { pool, candles, events, trades = [] } = detail;
  const totalTradesPages = Math.max(1, Math.ceil(trades.length / DETAIL_PAGE_SIZE));
  const safeTradesPage = Math.min(tradesPage, totalTradesPages);
  const pagedTrades = trades.slice(
    (safeTradesPage - 1) * DETAIL_PAGE_SIZE,
    safeTradesPage * DETAIL_PAGE_SIZE
  );
  const totalEventsPages = Math.max(1, Math.ceil(events.length / DETAIL_PAGE_SIZE));
  const safeEventsPage = Math.min(eventsPage, totalEventsPages);
  const pagedEvents = events.slice(
    (safeEventsPage - 1) * DETAIL_PAGE_SIZE,
    safeEventsPage * DETAIL_PAGE_SIZE
  );
  const sliceCount = range === "24h" ? 24 : range === "72h" ? 72 : candles.length;
  const visibleCandles = candles.slice(-sliceCount);
  const latestCandle = visibleCandles.at(-1);
  const firstCandle = visibleCandles[0];
  const displayOhlc =
    hoverOhlc ??
    (latestCandle
      ? {
          open: latestCandle.open,
          high: latestCandle.high,
          low: latestCandle.low,
          close: latestCandle.close,
          volume: latestCandle.volumeUsd,
        }
      : null);

  const priceChangePct =
    firstCandle && latestCandle && firstCandle.close > 0
      ? ((latestCandle.close - firstCandle.close) / firstCandle.close) * 100
      : 0;

  const vol24h = candles.slice(-24).reduce((s, c) => s + c.volumeUsd, 0);
  const totalRemovedUsd = events
    .filter((e) => e.kind === "remove")
    .reduce((s, e) => s + e.volumeUsd, 0);

  const WSOL_MINT = "So11111111111111111111111111111111111111112";
  const [rawBaseSym = "TOKEN", rawQuoteSym = "SOL"] = pool.name
    .split("/")
    .map((s) => s.trim().split(" ")[0]);
  const baseIsWsol = pool.baseTokenAddress === WSOL_MINT;
  const primaryPaySymbol = baseIsWsol ? rawBaseSym : rawQuoteSym;
  const primaryReceiveSymbol = baseIsWsol ? rawQuoteSym : rawBaseSym;
  const primaryInputMint = baseIsWsol ? pool.baseTokenAddress : pool.quoteTokenAddress;
  const primaryOutputMint = baseIsWsol ? pool.quoteTokenAddress : pool.baseTokenAddress;

  const paySymbol = isReversed ? primaryReceiveSymbol : primaryPaySymbol;
  const receiveSymbol = isReversed ? primaryPaySymbol : primaryReceiveSymbol;
  const inputMint = isReversed ? primaryOutputMint : primaryInputMint;
  const outputMint = isReversed ? primaryInputMint : primaryOutputMint;

  const origin = typeof window !== "undefined" ? window.location.origin : "http://localhost:3000";
  const actionUrl = `${origin}/api/actions/trade?pool=${encodeURIComponent(
    pool.address
  )}&inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}`;
  const dialUrl = `https://dial.to/?action=solana-action:${encodeURIComponent(actionUrl)}`;

  function copyAddr() {
    navigator.clipboard.writeText(pool.address);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function executeConfirmedSwap(amt: string) {
    const wallet = getStoredWallet();
    if (!wallet || wallet.name === "Watch Only") {
      window.open(
        `https://dial.to/?action=solana-action:${encodeURIComponent(`${actionUrl}&amount=${amt}`)}`,
        "_blank",
        "noreferrer"
      );
      return;
    }

    setPendingSwapAmt(null);
    setSwappingAmt(amt);
    setSwapErr(null);
    setSwapTxSig(null);
    try {
      const res = await fetch(
        `/api/actions/trade?pool=${encodeURIComponent(pool.address)}&amount=${amt}&inputMint=${encodeURIComponent(inputMint)}&outputMint=${encodeURIComponent(outputMint)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ account: wallet.address }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.transaction) {
        throw new Error(json.message || "Failed to build swap transaction");
      }
      const sig = await signAndSendBlinkTransaction(json.transaction, wallet.name);
      setSwapTxSig(sig);
    } catch (err) {
      setSwapErr(err instanceof Error ? err.message : "Swap failed");
    } finally {
      setSwappingAmt(null);
    }
  }

  function handleDirectSwap(amt: string) {
    // Approval gate: require explicit confirmation on risky/rugged/low-LP pools
    if (pool.status !== "active" || pool.latestReserveUsd < 10_000) {
      setPendingSwapAmt(amt);
      setSwapErr(null);
      return;
    }
    void executeConfirmedSwap(amt);
  }

  return (
    <div className="space-y-4">
      {/* Clean Back Breadcrumb Above Header */}
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 shadow-2xs transition hover:bg-slate-50 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>
      </div>

      {/* Top Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-5 py-3.5 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-bold tracking-tight text-slate-900">{pool.name}</h1>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
              {pool.dex}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                pool.status === "active"
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-rose-50 text-rose-700"
              }`}
            >
              {pool.status !== "active" && <ShieldAlert className="h-3 w-3" />}
              {pool.status}
            </span>
          </div>
          <button
            type="button"
            onClick={copyAddr}
            className="mt-0.5 inline-flex max-w-full items-center gap-1.5 font-mono text-[11px] text-slate-400 hover:text-slate-700"
          >
            <span className="max-w-[220px] truncate sm:max-w-none">{pool.address}</span>
            {copied ? <Check className="h-3 w-3 shrink-0 text-emerald-600" /> : <Copy className="h-3 w-3 shrink-0" />}
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onAskGhost(`Inspect pool ${pool.address} (${pool.name}) and check if it is safe to trade.`)
            }
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            <Sparkles className="h-3.5 w-3.5 text-sky-600" />
            Ask Ghost
          </button>
        </div>
      </div>

      {/* Main 2-Column Terminal Layout */}
      <div className="grid gap-4 lg:grid-cols-[1fr_308px]">
        {/* Left: Light-Mode TradingView Terminal + Events */}
        <div className="min-w-0 space-y-4">
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-xs">
            {/* Terminal Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <span className="font-semibold text-slate-900">{pool.name} · 1H</span>
                {displayOhlc && (
                  <span className="font-mono text-[11px] text-slate-400">
                    O <span className="text-slate-700">{formatPrice(displayOhlc.open)}</span>{" "}
                    H <span className="text-emerald-600">{formatPrice(displayOhlc.high)}</span>{" "}
                    L <span className="text-rose-600">{formatPrice(displayOhlc.low)}</span>{" "}
                    C <span className="text-slate-700">{formatPrice(displayOhlc.close)}</span>{" "}
                    Vol{" "}
                    <span className="text-slate-700">
                      ${Math.round(displayOhlc.volume).toLocaleString()}
                    </span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                {(["24h", "72h", "all"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`rounded-full px-2.5 py-0.5 font-medium uppercase transition ${
                      range === r ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500 hover:text-slate-900"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            {candles.length === 0 ? (
              <div className="flex h-[460px] items-center justify-center text-xs text-slate-400">
                No OHLCV candle data available for this pool.
              </div>
            ) : (
              <div ref={chartContainerRef} className="h-[460px] w-full" />
            )}
          </div>

          {/* Bottom Transactions & LP Events */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setTableTab("trades")}
                  className={`rounded-full px-3 py-1 transition ${
                    tableTab === "trades" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                  }`}
                >
                  Transactions ({trades.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTableTab("events")}
                  className={`rounded-full px-3 py-1 transition ${
                    tableTab === "events" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-500"
                  }`}
                >
                  LP Events ({events.length})
                </button>
              </div>
            </div>

            {tableTab === "trades" ? (
              trades.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                  No recent swap transactions found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-400">
                        <th className="py-2 font-medium">Time</th>
                        <th className="py-2 font-medium">Type</th>
                        <th className="py-2 font-medium">Price USD</th>
                        <th className="py-2 font-medium">Value</th>
                        <th className="py-2 font-medium">Maker</th>
                        <th className="py-2 font-medium">TX</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pagedTrades.map((tr, idx) => (
                        <tr key={`${tr.txHash}-${idx}`} className="hover:bg-slate-50">
                          <td className="py-2.5 text-slate-500">
                            {new Date(tr.timestamp * 1000).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                              second: "2-digit",
                            })}
                          </td>
                          <td className="py-2.5">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                tr.kind === "buy"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {tr.kind}
                            </span>
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-slate-700">
                            {formatPrice(tr.priceUsd)}
                          </td>
                          <td className="py-2.5 font-medium text-slate-900">
                            ${tr.volumeUsd.toFixed(2)}
                          </td>
                          <td className="py-2.5 font-mono text-[11px] text-slate-500">
                            {tr.txFromAddress.slice(0, 6)}...{tr.txFromAddress.slice(-4)}
                          </td>
                          <td className="py-2.5 font-mono text-[11px]">
                            <a
                              href={`https://solscan.io/tx/${tr.txHash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-sky-600 hover:underline"
                            >
                              {tr.txHash.slice(0, 8)}...
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                    <span>
                      Page {safeTradesPage} of {totalTradesPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safeTradesPage <= 1}
                        onClick={() => setTradesPage((p) => Math.max(1, p - 1))}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={safeTradesPage >= totalTradesPages}
                        onClick={() => setTradesPage((p) => Math.min(totalTradesPages, p + 1))}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </div>
              )
            ) : events.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-xs text-slate-400">
                No liquidity add/remove events recorded.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-400">
                      <th className="py-2 font-medium">Type</th>
                      <th className="py-2 font-medium">USD Value</th>
                      <th className="py-2 font-medium">Maker</th>
                      <th className="py-2 font-medium">TX</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedEvents.map((ev, idx) => (
                      <tr key={`${ev.txHash}-${idx}`} className="hover:bg-slate-50">
                        <td className="py-2.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium uppercase ${
                              ev.kind === "add"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {ev.kind}
                          </span>
                        </td>
                        <td className="py-2.5 font-medium text-slate-800">
                          ${Math.round(ev.volumeUsd).toLocaleString()}
                        </td>
                        <td className="py-2.5 font-mono text-[11px] text-slate-500">
                          {ev.txFromAddress.slice(0, 6)}...{ev.txFromAddress.slice(-4)}
                        </td>
                        <td className="py-2.5 font-mono text-[11px]">
                          <a
                            href={`https://solscan.io/tx/${ev.txHash}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-sky-600 hover:underline"
                          >
                            {ev.txHash.slice(0, 8)}...
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span>
                    Page {safeEventsPage} of {totalEventsPages}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safeEventsPage <= 1}
                      onClick={() => setEventsPage((p) => Math.max(1, p - 1))}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={safeEventsPage >= totalEventsPages}
                      onClick={() => setEventsPage((p) => Math.min(totalEventsPages, p + 1))}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Stats, Safety & Trade Sidebar */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="text-xs font-medium text-slate-400">Current Price</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold tracking-tight text-slate-900">
                {latestCandle ? formatPrice(latestCandle.close) : "$0.00"}
              </span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                  priceChangePct >= 0
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {priceChangePct >= 0 ? "+" : ""}
                {priceChangePct.toFixed(2)}%
              </span>
            </div>
            <div className="mt-2">
              <CoinGeckoAttribution />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
              <div>
                <div className="text-slate-400">Liquidity</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  ${Math.round(pool.latestReserveUsd).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-400">24h Volume</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  ${Math.round(vol24h).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Initial LP</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  ${Math.round(pool.initialReserveUsd).toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Pool Age</div>
                <div className="mt-0.5 font-semibold text-slate-900">
                  {formatAge(pool.poolCreatedAt)}
                </div>
              </div>
            </div>
          </div>

          {/* Safety Check Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              {pool.status === "active" ? (
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-rose-600" />
              )}
              <span>LP Safety Summary</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              {pool.status === "active"
                ? `Pool is active with $${Math.round(totalRemovedUsd).toLocaleString()} in tracked LP removals.`
                : `Flagged as ${pool.status.toUpperCase()} — $${Math.round(totalRemovedUsd).toLocaleString()} LP drained.`}
            </p>
          </div>

          {/* Jupiter Swap Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">Swap</span>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                Jupiter v6 · 1.5% slip
              </span>
            </div>

            <div className="mt-3 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 transition-within:border-slate-300 focus-within:border-slate-400 focus-within:bg-white">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>You pay</span>
                <div className="flex items-center gap-1">
                  {["0.1", "0.5", "1"].map((amt) => (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setSwapAmount(amt)}
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                        swapAmount === amt
                          ? "bg-slate-900 text-white"
                          : "bg-white text-slate-600 ring-1 ring-slate-200 hover:text-slate-900"
                      }`}
                    >
                      {amt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-2.5 flex items-center justify-between gap-3">
                <span className="inline-flex shrink-0 items-center rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-900 shadow-2xs ring-1 ring-slate-200">
                  {paySymbol}
                </span>
                <input
                  type="number"
                  min="0.0001"
                  step="any"
                  value={swapAmount}
                  onChange={(e) => setSwapAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-transparent text-right text-xl font-bold tracking-tight text-slate-900 tabular-nums placeholder-slate-300 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
              </div>
            </div>

            {/* Direction Flip */}
            <div className="relative z-10 -my-2.5 flex justify-center">
              <button
                type="button"
                onClick={() => setIsReversed((v) => !v)}
                title="Flip swap direction"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-xs transition hover:border-slate-300 hover:text-slate-900"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-slate-50/40 px-3.5 py-3">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Receive (est.)</span>
                {quoteLoading && <span>Fetching quote...</span>}
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="inline-flex shrink-0 items-center rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-900 ring-1 ring-slate-200">
                  {receiveSymbol}
                </span>
                <span className="text-right text-lg font-bold tracking-tight text-slate-900 tabular-nums">
                  {quoteOut !== null
                    ? quoteOut < 0.001
                      ? quoteOut.toExponential(3)
                      : quoteOut.toLocaleString(undefined, { maximumFractionDigits: 4 })
                    : "—"}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={swappingAmt !== null || !swapAmount || Number(swapAmount) <= 0}
              onClick={() => handleDirectSwap(swapAmount)}
              className="mt-3.5 inline-flex w-full items-center justify-center gap-1.5 rounded-full bg-slate-900 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Zap className="h-3.5 w-3.5" />
              {swappingAmt
                ? "Confirming in Wallet..."
                : `Swap ${swapAmount || "0"} ${paySymbol} → ${receiveSymbol}`}
            </button>

            {pendingSwapAmt && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                <div className="font-semibold">Safety Approval Required</div>
                <p className="mt-1 text-amber-800">
                  {pool.status !== "active"
                    ? `This pool is flagged as ${pool.status.toUpperCase()}.`
                    : `This pool has low liquidity ($${Math.round(pool.latestReserveUsd).toLocaleString()}).`}{" "}
                  Confirm swapping {pendingSwapAmt} SOL?
                </p>
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => executeConfirmedSwap(pendingSwapAmt)}
                    className="rounded-full bg-slate-900 px-3 py-1 font-medium text-white hover:bg-slate-800"
                  >
                    Approve &amp; Sign
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingSwapAmt(null)}
                    className="rounded-full border border-amber-300 bg-white px-3 py-1 font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {swapTxSig && (
              <a
                href={`https://solscan.io/tx/${swapTxSig}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-700 hover:underline"
              >
                <span>Swap submitted!</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {swapErr && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] leading-relaxed break-words [overflow-wrap:anywhere] text-rose-700">
                {swapErr}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
