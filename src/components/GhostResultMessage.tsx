"use client";

import { AlertTriangle, ExternalLink, ShieldCheck } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { BacktestResponse, BacktestResult, WatcherAlert } from "@/types/ghostpool";
import { CoinGeckoAttribution } from "./CoinGeckoAttribution";

/**
 * Renders the Naive vs. Reality vs. Tuned backtest comparison card inside Ghost Chat,
 * including failure diagnostics, equity curves, tuned StrategyAST, and watcher deployment.
 */
export function GhostResultMessage({
  res,
  watching,
  alerts,
  onDeploy,
  onSelectPool,
}: {
  res: BacktestResponse;
  watching: boolean;
  alerts: WatcherAlert[];
  onDeploy: () => void;
  onSelectPool: (addr: string) => void;
}) {
  const chartData = res.reality.equityCurve.map((pt, idx) => ({
    step: `T${idx}`,
    Naive:
      res.naive.equityCurve[idx]?.equityUsd ??
      res.naive.equityCurve.at(-1)?.equityUsd ??
      10000,
    Reality: pt.equityUsd,
    Tuned:
      res.tunedReality.equityCurve[idx]?.equityUsd ??
      res.tunedReality.equityCurve.at(-1)?.equityUsd ??
      10000,
  }));

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
      <p className="text-[13px] leading-relaxed text-slate-700">{res.diagnosis.summary}</p>

      {res.diagnosis.failurePatterns.length > 0 && (
        <ul className="space-y-1.5">
          {res.diagnosis.failurePatterns.map((pat, i) => (
            <li key={i} className="flex items-start gap-2 text-xs text-slate-500">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>{pat}</span>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-3 md:grid-cols-3">
        <KpiCard
          title="Ignoring Rugs (Naive)"
          result={res.naive}
          accent="text-sky-600"
          subtitle={`${res.datasetStats.activePools} surviving pools`}
        />
        <KpiCard
          title="Real World (With Rugs)"
          result={res.reality}
          accent="text-rose-600"
          subtitle={`${res.datasetStats.deadOrRuggedPools} dead/rugged`}
        />
        <KpiCard
          title="Ghost's Safer Fix"
          result={res.tunedReality}
          accent="text-emerald-600"
          subtitle="Filtered for safety"
        />
      </div>

      <div className="h-52 w-full rounded-xl border border-slate-100 bg-slate-50/50 p-3">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="step" stroke="#64748b" fontSize={11} />
            <YAxis stroke="#64748b" fontSize={11} width={48} />
            <Tooltip
              contentStyle={{
                backgroundColor: "#ffffff",
                borderColor: "#e2e8f0",
                borderRadius: "0.75rem",
                fontSize: 12,
              }}
            />
            <Legend />
            <Line type="monotone" dataKey="Naive" stroke="#0284c7" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="Reality" stroke="#e11d48" strokeWidth={2} dot={false} />
            <Line type="monotone" dataKey="Tuned" stroke="#059669" strokeWidth={2.5} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer font-medium text-slate-700">
            View Tuned StrategyAST
          </summary>
          <pre className="mt-2 max-w-full overflow-x-auto rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-700">
            {JSON.stringify(res.refinedAst, null, 2)}
          </pre>
        </details>
        <button
          type="button"
          onClick={onDeploy}
          disabled={watching}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {watching ? "Scanning..." : "Deploy Blink Watcher"}
        </button>
      </div>
      <div className="flex justify-end">
        <CoinGeckoAttribution />
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          {alerts.slice(0, 2).map((a) => (
            <div
              key={a.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
            >
              <button
                type="button"
                onClick={() => onSelectPool(a.poolAddress)}
                className="font-medium text-slate-900 hover:text-sky-600 hover:underline"
              >
                {a.poolName}
              </button>
              <a
                href={a.blinkUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
              >
                Open Blink <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Compact KPI summary card for a single backtest simulation mode. */
function KpiCard({
  title,
  result,
  accent,
  subtitle,
}: {
  title: string;
  result: BacktestResult;
  accent: string;
  subtitle: string;
}) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
      <div className="text-xs font-medium text-slate-500">{title}</div>
      <div className={`mt-2 text-3xl font-bold ${accent}`}>
        {result.totalReturnPct >= 0 ? "+" : ""}
        {result.totalReturnPct}%
      </div>
      <div className="mt-1 text-xs text-slate-400">{subtitle}</div>
      <div className="mt-4 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 text-xs sm:grid-cols-3">
        <div>
          <div className="text-slate-400">Win Rate</div>
          <div className="font-semibold text-slate-800">{result.winRatePct}%</div>
        </div>
        <div>
          <div className="text-slate-400">Trades</div>
          <div className="font-semibold text-slate-800">{result.tradeCount}</div>
        </div>
        <div>
          <div className="text-slate-400">Rugs Hit</div>
          <div className="font-semibold text-rose-600">{result.rugsHitCount}</div>
        </div>
      </div>
    </div>
  );
}
