"use client";

import { Plus, Search, Trash2 } from "lucide-react";
import type { ChatMessage, SavedStrategy } from "@/types/ghostpool";

interface StrategyHistoryViewProps {
  savedStrategies: SavedStrategy[];
  filter: "all" | "watching" | "paused";
  search: string;
  watching: boolean;
  onFilterChange: (f: "all" | "watching" | "paused") => void;
  onSearchChange: (q: string) => void;
  onNewStrategy: () => void;
  onToggleWatcher: (id: string, nextActive: boolean) => void;
  onDeleteStrategy: (id: string) => void;
  onScanNow: (strategyId: string) => void;
  onOpenInChat: (initialMessages: ChatMessage[]) => void;
}

/**
 * Displays saved backtested strategies with watcher status toggles,
 * Naive vs. Reality vs. Tuned performance metrics, and deletion controls.
 */
export function StrategyHistoryView({
  savedStrategies,
  filter,
  search,
  watching,
  onFilterChange,
  onSearchChange,
  onNewStrategy,
  onToggleWatcher,
  onDeleteStrategy,
  onScanNow,
  onOpenInChat,
}: StrategyHistoryViewProps) {
  const q = search.trim().toLowerCase();
  const filteredStrategies = savedStrategies.filter((s) => {
    if (filter === "watching" && !s.watcherActive) return false;
    if (filter === "paused" && s.watcherActive) return false;
    if (!q) return true;
    const name = String((s.ast as { name?: string })?.name || "").toLowerCase();
    return s.prompt.toLowerCase().includes(q) || name.includes(q);
  });

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Strategy</h1>
          <p className="mt-1 text-xs text-slate-500">
            Review backtested strategies, toggle live watchers, or reopen runs in Ghost Chat.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewStrategy}
          className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          New Strategy
        </button>
      </div>

      {/* Filter Pills + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-full border border-slate-200/90 bg-white p-1 text-xs shadow-xs">
          {(
            [
              ["all", `All (${savedStrategies.length})`],
              ["watching", `Watching (${savedStrategies.filter((s) => s.watcherActive).length})`],
              ["paused", `Paused (${savedStrategies.filter((s) => !s.watcherActive).length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => onFilterChange(key)}
              className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                filter === key
                  ? "active-pill"
                  : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search strategies..."
            className="w-full rounded-full border border-slate-200/90 bg-white py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder-slate-400 shadow-xs focus:border-slate-300 focus:outline-none"
          />
        </div>
      </div>

      {filteredStrategies.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
          {savedStrategies.length === 0
            ? "No saved strategies yet. Ask Ghost to create or backtest a strategy in Chat."
            : "No strategies match your current filter."}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredStrategies.map((s) => {
            const astObj = (s.refinedAst || s.ast || {}) as {
              name?: string;
              entry?: {
                minPoolAgeHours?: number;
                minReserveUsd?: number;
                requireNoMajorLpRemoval?: boolean;
              };
              exit?: {
                takeProfitPct?: number;
                stopLossPct?: number;
              };
            };
            const title = astObj.name || "Custom Strategy";
            const dateStr = new Date(s.createdAt * 1000).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
            });

            return (
              <div
                key={s.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs transition hover:border-slate-300"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">{title}</h2>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          s.watcherActive
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            s.watcherActive ? "bg-emerald-500" : "bg-slate-400"
                          }`}
                        />
                        {s.watcherActive ? "Watching" : "Paused"}
                      </span>
                      <span className="text-[11px] text-slate-400">{dateStr}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{s.prompt}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={s.watcherActive}
                      title={s.watcherActive ? "Pause watcher" : "Activate watcher"}
                      onClick={() => onToggleWatcher(s.id, !s.watcherActive)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        s.watcherActive
                          ? "bg-[#1456d0] dark:bg-blue-500"
                          : "bg-slate-200 dark:bg-[#2a3342]"
                      }`}
                    >
                      <span
                        className={`pointer-events-none block h-5 w-5 rounded-full bg-[#ffffff] shadow-xs transition-transform ${
                          s.watcherActive ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      title="Delete strategy"
                      onClick={() => onDeleteStrategy(s.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Performance Comparison Grid */}
                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5">
                    <div className="text-[10px] font-medium text-slate-400 uppercase">
                      Naive (No Rugs)
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <span className="text-base font-bold text-slate-900">
                        {s.naive.totalReturnPct >= 0 ? "+" : ""}
                        {s.naive.totalReturnPct}%
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {s.naive.winRatePct}% win · {s.naive.tradeCount}t
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5">
                    <div className="text-[10px] font-medium text-slate-400 uppercase">
                      Reality (With Rugs)
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <span
                        className={`text-base font-bold ${
                          s.reality.totalReturnPct >= 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {s.reality.totalReturnPct >= 0 ? "+" : ""}
                        {s.reality.totalReturnPct}%
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {s.reality.rugsHitCount} rugs · {s.reality.tradeCount}t
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 px-3.5 py-2.5">
                    <div className="text-[10px] font-medium text-slate-400 uppercase">
                      Tuned Strategy
                    </div>
                    <div className="mt-0.5 flex items-baseline justify-between">
                      <span
                        className={`text-base font-bold ${
                          s.tunedReality.totalReturnPct >= 0
                            ? "text-emerald-600"
                            : "text-rose-600"
                        }`}
                      >
                        {s.tunedReality.totalReturnPct >= 0 ? "+" : ""}
                        {s.tunedReality.totalReturnPct}%
                      </span>
                      <span className="text-[11px] text-slate-500">
                        {s.tunedReality.winRatePct}% win · {s.tunedReality.rugsHitCount} rugs
                      </span>
                    </div>
                  </div>
                </div>

                {/* Tuned Rule Pills & Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    {astObj.entry?.minPoolAgeHours !== undefined && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5">
                        Age ≥ {astObj.entry.minPoolAgeHours}h
                      </span>
                    )}
                    {astObj.entry?.minReserveUsd !== undefined && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5">
                        LP ≥ ${Math.round(astObj.entry.minReserveUsd).toLocaleString()}
                      </span>
                    )}
                    {astObj.exit?.takeProfitPct !== undefined && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5">
                        TP +{astObj.exit.takeProfitPct}%
                      </span>
                    )}
                    {astObj.exit?.stopLossPct !== undefined && (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5">
                        SL -{astObj.exit.stopLossPct}%
                      </span>
                    )}
                    {astObj.entry?.requireNoMajorLpRemoval && (
                      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                        Anti-Rug
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {s.watcherActive && (
                      <button
                        type="button"
                        onClick={() => onScanNow(s.id)}
                        disabled={watching}
                        className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
                      >
                        {watching ? "Scanning..." : "Scan Now"}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onOpenInChat([
                          { id: crypto.randomUUID(), role: "user", text: s.prompt },
                          {
                            id: crypto.randomUUID(),
                            role: "assistant",
                            text: s.diagnosis.summary,
                            toolsUsed: ["run_backtest"],
                            result: s,
                          },
                        ])
                      }
                      className="rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
                    >
                      Open in Chat
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
