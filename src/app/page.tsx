"use client";

import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { CoinGeckoAttribution } from "@/components/CoinGeckoAttribution";
import { GhostResultMessage } from "@/components/GhostResultMessage";
import { PoolDetailView } from "@/components/PoolDetailView";
import { SidebarNav } from "@/components/SidebarNav";
import { Skeleton } from "@/components/Skeleton";
import { StrategyHistoryView } from "@/components/StrategyHistoryView";
import { WalletCard } from "@/components/WalletCard";
import { getStoredWallet } from "@/lib/client-wallet";
import {
  DEFAULT_SUBTAB,
  formatCompactUsd,
  formatToolLabel,
  type ActiveTab,
  type BacktestResponse,
  type ChatMessage,
  type ChatSession,
  type DexBreakdownItem,
  type GhostPlugin,
  type LiquidityEventItem,
  type PoolAnalyticsCharts,
  type PoolItem,
  type RuggedPoolItem,
  type SavedStrategy,
  type SubTab,
  type WatcherAlert,
} from "@/types/ghostpool";
import {
  Activity,
  AlertTriangle,
  ArrowUp,
  BarChart3,
  Bell,
  Check,
  ChevronDown,
  Code2,
  Compass,
  Copy,
  Database,
  ExternalLink,
  History,
  Layers,
  Loader2,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const AGENT_TOOLS_META = [
  {
    name: "query_pool_ledger",
    purpose: "Search and filter Solana pools by status (active, dead, rugged), DEX, or reserve.",
    params: "status, search, minReserveUsd, limit",
  },
  {
    name: "inspect_pool_history",
    purpose: "Fetch OHLCV candles and LP add/remove events for any Solana pool.",
    params: "poolAddress",
  },
  {
    name: "run_backtest",
    purpose: "Compare Naive vs. Reality dead-pool simulation and auto-tune safer filters.",
    params: "name, promptSummary, minPoolAgeHours, minReserveUsd, ...",
  },
  {
    name: "deploy_blink_watcher",
    purpose: "Generate a 1-click Jupiter v6 Solana Blink execution link for an active pool.",
    params: "poolAddress",
  },
];

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [subTab, setSubTab] = useState<SubTab>("pulse");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [walletOpen, setWalletOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark" | "system">("system");
  const [slippageBps, setSlippageBps] = useState<number>(150);
  const [approvalGate, setApprovalGate] = useState(true);
  const [selectedPoolAddress, setSelectedPoolAddress] = useState<string | null>(null);

  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [thinkingLabel, setThinkingLabel] = useState("Thinking...");
  const [liveTools, setLiveTools] = useState<
    Array<{ id: string; name: string; status: "running" | "done" }>
  >([]);
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatSessions, setChatSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>("");
  const [sessionsMenuOpen, setSessionsMenuOpen] = useState(true);
  const [chatHydrated, setChatHydrated] = useState(false);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [msgFeedback, setMsgFeedback] = useState<Record<string, "good" | "bad">>({});
  const [savedStrategies, setSavedStrategies] = useState<SavedStrategy[]>([]);
  const [historyFilter, setHistoryFilter] = useState<"all" | "watching" | "paused">("all");
  const [historySearch, setHistorySearch] = useState("");
  const [pluginsList, setPluginsList] = useState<GhostPlugin[]>([]);
  const [pluginFilter, setPluginFilter] = useState<"all" | "connector" | "skill" | "connector+skill">("all");
  const [addPluginOpen, setAddPluginOpen] = useState(false);
  const [pluginType, setPluginType] = useState<"connector" | "skill" | "connector+skill">("connector");
  const [pluginName, setPluginName] = useState("");
  const [pluginDesc, setPluginDesc] = useState("");
  const [pluginUrl, setPluginUrl] = useState("");
  const [pluginSkill, setPluginSkill] = useState("");

  const [alerts, setAlerts] = useState<WatcherAlert[]>([]);
  const [watching, setWatching] = useState(false);

  const [poolsList, setPoolsList] = useState<PoolItem[]>([]);
  const [dexBreakdown, setDexBreakdown] = useState<DexBreakdownItem[]>([]);
  const [ruggedPools, setRuggedPools] = useState<RuggedPoolItem[]>([]);
  const [recentEvents, setRecentEvents] = useState<LiquidityEventItem[]>([]);

  const [ledgerSearch, setLedgerSearch] = useState("");
  const [ledgerStatus, setLedgerStatus] = useState<"all" | "active" | "dead_rugged">("all");
  const [ledgerPage, setLedgerPage] = useState(1);
  const LEDGER_PAGE_SIZE = 15;
  const [eventsSearch, setEventsSearch] = useState("");
  const [eventsKind, setEventsKind] = useState<"all" | "add" | "remove">("all");
  const [eventsPage, setEventsPage] = useState(1);
  const EVENTS_PAGE_SIZE = 15;

  const [overviewWindow, setOverviewWindow] = useState<"24h" | "7d" | "30d" | "all">("all");
  const [poolsLoading, setPoolsLoading] = useState(true);
  const [poolStats, setPoolStats] = useState({
    totalPools: 0,
    activePools: 0,
    deadOrRuggedPools: 0,
    totalReserveUsd: 0,
    totalVolume24h: 0,
    totalLiqEvents: 0,
  });
  const [analyticsCharts, setAnalyticsCharts] = useState<PoolAnalyticsCharts>({
    survivalSeries: [],
    topPoolsSeries: [],
    volumeSeries: [],
    liquidityFlowSeries: [],
  });

  function switchTopTab(tab: ActiveTab) {
    setSelectedPoolAddress(null);
    setActiveTab(tab);
    setSubTab(DEFAULT_SUBTAB[tab]);
  }

  async function refreshPools(win: "24h" | "7d" | "30d" | "all" = overviewWindow) {
    setPoolsLoading(true);
    try {
      const res = await fetch(`/api/pools?window=${win}`).then((r) => r.json());
      if (res.stats) setPoolStats(res.stats);
      if (res.charts) setAnalyticsCharts(res.charts);
      if (res.pools) {
        setPoolsList(res.pools);
      }
      if (res.dexBreakdown) setDexBreakdown(res.dexBreakdown);
      if (res.ruggedPools) setRuggedPools(res.ruggedPools);
      if (res.recentEvents) setRecentEvents(res.recentEvents);
    } finally {
      setPoolsLoading(false);
    }
  }

  async function refreshStrategies() {
    const res = await fetch("/api/strategies").then((r) => r.json()).catch(() => null);
    if (res?.strategies) setSavedStrategies(res.strategies);
  }

  async function refreshPlugins() {
    const res = await fetch("/api/plugins").then((r) => r.json()).catch(() => null);
    if (res?.plugins) setPluginsList(res.plugins);
  }

  async function refreshAlerts() {
    const res = await fetch("/api/watcher/tick").then((r) => r.json()).catch(() => null);
    if (res?.alerts) setAlerts(res.alerts);
  }

  useEffect(() => {
    refreshPools().catch(() => {});
    refreshStrategies().catch(() => {});
    refreshPlugins().catch(() => {});
    refreshAlerts().catch(() => {});

    try {
      const raw = localStorage.getItem("ghostpool_settings");
      if (raw) {
        const s = JSON.parse(raw) as {
          theme?: "light" | "dark" | "system";
          slippageBps?: number;
          approvalGate?: boolean;
        };
        if (s.theme === "light" || s.theme === "dark" || s.theme === "system") {
          setTheme(s.theme);
        }
        if (typeof s.slippageBps === "number") setSlippageBps(s.slippageBps);
        if (typeof s.approvalGate === "boolean") setApprovalGate(s.approvalGate);
      }
    } catch {
      // ignore
    }

    try {
      const rawSessions = localStorage.getItem("ghostpool_chat_sessions");
      if (rawSessions) {
        const parsed = JSON.parse(rawSessions) as ChatSession[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setChatSessions(parsed);
          setActiveSessionId(parsed[0].id);
          setChatMessages(Array.isArray(parsed[0].messages) ? parsed[0].messages : []);
          setChatHydrated(true);
          return;
        }
      }
      const rawLegacy = localStorage.getItem("ghostpool_chat_messages");
      if (rawLegacy) {
        const parsedMsgs = JSON.parse(rawLegacy) as ChatMessage[];
        if (Array.isArray(parsedMsgs) && parsedMsgs.length > 0) {
          const initial: ChatSession = {
            id: crypto.randomUUID(),
            title: deriveSessionTitle(parsedMsgs),
            messages: parsedMsgs,
            updatedAt: Date.now(),
          };
          setChatSessions([initial]);
          setActiveSessionId(initial.id);
          setChatMessages(parsedMsgs);
          setChatHydrated(true);
          return;
        }
      }
    } catch {
      // ignore
    }
    const freshId = crypto.randomUUID();
    setChatSessions([{ id: freshId, title: "New chat", messages: [], updatedAt: Date.now() }]);
    setActiveSessionId(freshId);
    setChatHydrated(true);
  }, []);

  function deriveSessionTitle(msgs: ChatMessage[]): string {
    const firstUser = msgs.find((m) => m.role === "user");
    if (!firstUser) return "New chat";
    const t = firstUser.text.trim();
    return t.length > 34 ? `${t.slice(0, 34)}...` : t;
  }

  function startNewChatSession(initialMessages: ChatMessage[] = []) {
    if (chatMessages.length === 0 && initialMessages.length === 0) {
      setActiveTab("ghost");
      setSubTab("chat");
      setSelectedPoolAddress(null);
      setMobileNavOpen(false);
      return;
    }
    const nextSession: ChatSession = {
      id: crypto.randomUUID(),
      title: deriveSessionTitle(initialMessages),
      messages: initialMessages,
      updatedAt: Date.now(),
    };
    setChatSessions((prev) => [nextSession, ...prev].slice(0, 20));
    setActiveSessionId(nextSession.id);
    setChatMessages(initialMessages);
    setActiveTab("ghost");
    setSubTab("chat");
    setSelectedPoolAddress(null);
    setMobileNavOpen(false);
  }

  function selectChatSession(sessionId: string) {
    const target = chatSessions.find((s) => s.id === sessionId);
    if (!target) return;
    setActiveSessionId(target.id);
    setChatMessages(target.messages);
    setActiveTab("ghost");
    setSubTab("chat");
    setSelectedPoolAddress(null);
    setMobileNavOpen(false);
  }

  function deleteChatSession(sessionId: string) {
    const remaining = chatSessions.filter((s) => s.id !== sessionId);
    if (remaining.length === 0) {
      const fresh: ChatSession = {
        id: crypto.randomUUID(),
        title: "New chat",
        messages: [],
        updatedAt: Date.now(),
      };
      setChatSessions([fresh]);
      setActiveSessionId(fresh.id);
      setChatMessages([]);
      return;
    }
    setChatSessions(remaining);
    if (activeSessionId === sessionId) {
      setActiveSessionId(remaining[0].id);
      setChatMessages(remaining[0].messages);
    }
  }

  useEffect(() => {
    if (!chatHydrated || !activeSessionId) return;
    setChatSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === activeSessionId);
      const trimmedMsgs = chatMessages.slice(-40);
      const updatedEntry: ChatSession = {
        id: activeSessionId,
        title: deriveSessionTitle(trimmedMsgs),
        messages: trimmedMsgs,
        updatedAt: idx >= 0 && prev[idx].messages.length === trimmedMsgs.length
          ? prev[idx].updatedAt
          : Date.now(),
      };
      const next =
        idx >= 0
          ? prev.map((s) => (s.id === activeSessionId ? updatedEntry : s))
          : [updatedEntry, ...prev];
      try {
        localStorage.setItem("ghostpool_chat_sessions", JSON.stringify(next.slice(0, 20)));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }, [chatMessages, activeSessionId, chatHydrated]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const syncTheme = () => {
      const isDark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", isDark);
    };
    syncTheme();
    if (theme !== "system") return;
    mq.addEventListener("change", syncTheme);
    return () => mq.removeEventListener("change", syncTheme);
  }, [theme]);

  function updateSettings(next: {
    theme?: "light" | "dark" | "system";
    slippageBps?: number;
    approvalGate?: boolean;
  }) {
    const t = next.theme ?? theme;
    const sl = next.slippageBps ?? slippageBps;
    const ag = next.approvalGate ?? approvalGate;
    setTheme(t);
    setSlippageBps(sl);
    setApprovalGate(ag);
    localStorage.setItem(
      "ghostpool_settings",
      JSON.stringify({ theme: t, slippageBps: sl, approvalGate: ag })
    );
  }

  async function handleTogglePlugin(id: string, enabled: boolean) {
    setPluginsList((prev) => prev.map((p) => (p.id === id ? { ...p, enabled } : p)));
    await fetch("/api/plugins", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, enabled }),
    });
  }

  async function handleToggleStrategyWatcher(id: string, watcherActive: boolean) {
    setSavedStrategies((prev) =>
      prev.map((s) => (s.id === id ? { ...s, watcherActive } : s))
    );
    await fetch("/api/strategies", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, watcherActive }),
    }).catch(() => {});
  }

  async function handleDeleteStrategy(id: string) {
    setSavedStrategies((prev) => prev.filter((s) => s.id !== id));
    await fetch(`/api/strategies?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    }).catch(() => {});
  }

  function handleCopyMessage(msgId: string, text: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedMsgId(msgId);
    setTimeout(() => {
      setCopiedMsgId((curr) => (curr === msgId ? null : curr));
    }, 1500);
  }

  async function handleRateMessage(msgIdx: number, rating: "good" | "bad") {
    const msg = chatMessages[msgIdx];
    if (!msg) return;
    setMsgFeedback((prev) => ({ ...prev, [msg.id]: rating }));
    const prevUserMsg = [...chatMessages.slice(0, msgIdx)]
      .reverse()
      .find((m) => m.role === "user");
    await fetch("/api/agent/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messageId: msg.id,
        userPrompt: prevUserMsg?.text || "",
        assistantReply: msg.text,
        toolsUsed: msg.toolsUsed || [],
        rating,
      }),
    }).catch(() => {});
  }

  async function handleAddPlugin(e: React.FormEvent) {
    e.preventDefault();
    if (!pluginName.trim() || !pluginDesc.trim()) return;
    if (pluginType !== "skill" && !pluginUrl.trim()) return;
    if (pluginType !== "connector" && !pluginSkill.trim()) return;

    const res = await fetch("/api/plugins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: pluginName.trim(),
        description: pluginDesc.trim(),
        pluginType,
        endpointUrl: pluginType !== "skill" ? pluginUrl.trim() : undefined,
        skillPrompt: pluginType !== "connector" ? pluginSkill.trim() : undefined,
      }),
    });
    if (res.ok) {
      setPluginName("");
      setPluginDesc("");
      setPluginUrl("");
      setPluginSkill("");
      setAddPluginOpen(false);
      await refreshPlugins();
    }
  }

  async function handleDeletePlugin(id: string) {
    setPluginsList((prev) => prev.filter((p) => p.id !== id));
    await fetch(`/api/plugins?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  }

  async function executeBacktest(promptText: string) {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      text: trimmed,
    };
    const nextHistory = [...chatMessages, userMsg];
    setChatMessages(nextHistory);
    setPrompt("");
    setActiveTab("ghost");
    setSubTab("chat");
    setLoading(true);
    setThinkingLabel("Thinking...");
    setLiveTools([]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress: getStoredWallet()?.address,
          messages: nextHistory.map((m) => ({
            role: m.role,
            content: m.text,
          })),
        }),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Agent request failed");
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("Streaming response unavailable");

      const decoder = new TextDecoder();
      let buffer = "";
      let finalPayload: {
        reply?: string;
        toolsUsed?: string[];
        backtestResult?: BacktestResponse;
        blinkAlerts?: WatcherAlert[];
      } | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as {
            type: string;
            label?: string;
            id?: string;
            name?: string;
            error?: string;
            reply?: string;
            toolsUsed?: string[];
            backtestResult?: BacktestResponse;
            blinkAlerts?: WatcherAlert[];
          };

          if (ev.type === "thinking" && ev.label) {
            setThinkingLabel(ev.label);
          } else if (ev.type === "tool_start" && ev.id && ev.name) {
            setThinkingLabel(formatToolLabel(ev.name));
            setLiveTools((prev) => [
              ...prev,
              { id: ev.id!, name: ev.name!, status: "running" },
            ]);
          } else if (ev.type === "tool_done" && ev.id) {
            setLiveTools((prev) =>
              prev.map((t) => (t.id === ev.id ? { ...t, status: "done" } : t))
            );
          } else if (ev.type === "error") {
            throw new Error(ev.error || "Agent request failed");
          } else if (ev.type === "final") {
            finalPayload = ev;
          }
        }
      }

      if (!finalPayload) throw new Error("Agent returned no final response");

      if (Array.isArray(finalPayload.blinkAlerts) && finalPayload.blinkAlerts.length > 0) {
        setAlerts((prev) => [...finalPayload!.blinkAlerts!, ...prev]);
      }

      setChatMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: finalPayload!.reply || "Done.",
          toolsUsed: finalPayload!.toolsUsed || [],
          result: finalPayload!.backtestResult,
          blinkAlerts: finalPayload!.blinkAlerts || [],
        },
      ]);
      refreshStrategies().catch(() => {});
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown error";
      setChatMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: msg,
          error: msg,
        },
      ]);
    } finally {
      setLoading(false);
      setLiveTools([]);
    }
  }

  async function triggerWatcher(strategyId: string) {
    setWatching(true);
    try {
      const res = await fetch("/api/watcher/tick", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strategyId }),
      });
      const json = await res.json();
      if (res.ok) setAlerts(json.alerts || []);
    } finally {
      setWatching(false);
    }
  }

  function handleSelectSubTab(nextSub: SubTab) {
    setSelectedPoolAddress(null);
    setSubTab(nextSub);
    setMobileNavOpen(false);
    if (nextSub === "history") refreshStrategies().catch(() => {});
    if (nextSub === "tools") refreshPlugins().catch(() => {});
  }

  return (
    <div className="relative h-dvh overflow-hidden bg-[#f7f8fa] text-slate-900">
      {/* Full-Body-Width Bottom Copper Glow */}
      <div
        aria-hidden="true"
        className="copper-bottom-glow pointer-events-none absolute inset-x-0 bottom-0 z-0 h-96"
      />
      <div className="relative flex h-full w-full gap-3 p-2.5 sm:gap-6 sm:p-3.5">
        {/* Context-Aware Left Floating Sidebar */}
        <aside
          className={`sticky top-3.5 hidden h-[calc(100vh-28px)] shrink-0 flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-xs transition-all lg:flex ${
            sidebarCollapsed ? "w-[68px]" : "w-56"
          }`}
        >
          <div className="space-y-6">
            {/* Brand */}
            <div
              className={`flex items-center pt-1 ${
                sidebarCollapsed ? "justify-center" : "gap-2.5 px-2"
              }`}
            >
              <img
                src="/ghostpool-icon.svg"
                alt="GhostPool"
                className="h-8 w-8 shrink-0 rounded-lg border border-slate-200"
              />
              {!sidebarCollapsed && (
                <span className="text-lg font-bold tracking-tight text-slate-900">
                  GhostPool
                </span>
              )}
            </div>

            <SidebarNav
              activeTab={activeTab}
              subTab={subTab}
              collapsed={sidebarCollapsed}
              chatSessions={chatSessions}
              activeSessionId={activeSessionId}
              sessionsMenuOpen={sessionsMenuOpen}
              onToggleSessionsMenu={() => setSessionsMenuOpen((v) => !v)}
              onSelectSubTab={handleSelectSubTab}
              onSelectSession={selectChatSession}
              onDeleteSession={deleteChatSession}
              onNewChat={() => startNewChatSession()}
            />
          </div>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className={`flex items-center rounded-xl border border-slate-200/80 bg-slate-50 p-2.5 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 ${
              sidebarCollapsed ? "justify-center" : "justify-between px-3"
            }`}
          >
            {!sidebarCollapsed && <span>Collapse</span>}
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </aside>

        {/* Main Content */}
        <div className="relative flex h-full min-w-0 flex-1 flex-col">
          {/* Top Floating Bar (Fixed above scroll area) */}
          <header
            className={`relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 pt-0.5 sm:grid sm:grid-cols-[1fr_auto_1fr] ${
              activeTab === "ghost" ? "mb-4 sm:mb-6" : "mb-6 sm:mb-16"
            }`}
          >
            <div className="flex items-center lg:hidden">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                title="Open menu"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-200/90 bg-white text-slate-600 shadow-xs transition hover:bg-slate-100 hover:text-slate-900"
              >
                <Menu className="h-4 w-4" />
              </button>
            </div>
            <div className="hidden lg:block" />

            {/* Centered Pill Nav */}
            <div className="flex items-center gap-1 justify-self-center rounded-full border border-slate-200/90 bg-white p-1 shadow-xs sm:gap-2 sm:p-1.5">
              <TopPill
                icon={<Compass className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                label="Overview"
                active={activeTab === "overview"}
                onClick={() => switchTopTab("overview")}
              />
              <TopPill
                icon={<Sparkles className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                label="Ghost"
                active={activeTab === "ghost"}
                onClick={() => switchTopTab("ghost")}
              />
              <TopPill
                icon={<Bell className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                label="Alerts"
                active={activeTab === "alerts"}
                onClick={() => switchTopTab("alerts")}
              />
            </div>

            {/* Right Utility Pill */}
            <div className="flex items-center gap-1 justify-self-end rounded-full border border-slate-200/90 bg-white p-1 shadow-xs sm:gap-3 sm:p-1.5 sm:pl-4">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                title="Quick Search (⌘K)"
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 sm:h-9 sm:w-9"
              >
                <Search className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="Settings"
                className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 sm:h-9 sm:w-9"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setWalletOpen((v) => !v)}
                title="Toggle SOL Wallet"
                className={`flex h-8 w-8 items-center justify-center rounded-full border text-[10px] font-bold transition sm:h-9 sm:w-9 sm:text-[11px] ${
                  walletOpen
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                SOL
              </button>
            </div>
          </header>

          {/* Mobile / Tablet Navigation Drawer */}
          {mobileNavOpen && (
            <div
              className="fixed inset-0 z-50 flex bg-slate-950/35 backdrop-blur-xs lg:hidden"
              onClick={() => setMobileNavOpen(false)}
            >
              <div
                className="flex h-full w-64 flex-col justify-between border-r border-slate-200 bg-white p-4 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="space-y-6">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <img
                        src="/ghostpool-icon.svg"
                        alt="GhostPool"
                        className="h-8 w-8 shrink-0 rounded-lg border border-slate-200"
                      />
                      <span className="text-lg font-bold tracking-tight text-slate-900">
                        GhostPool
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMobileNavOpen(false)}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

<SidebarNav
                    activeTab={activeTab}
                    subTab={subTab}
                    chatSessions={chatSessions}
                    activeSessionId={activeSessionId}
                    sessionsMenuOpen={sessionsMenuOpen}
                    onToggleSessionsMenu={() => setSessionsMenuOpen((v) => !v)}
                    onSelectSubTab={handleSelectSubTab}
                    onSelectSession={selectChatSession}
                    onDeleteSession={deleteChatSession}
                    onNewChat={() => startNewChatSession()}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Scrollable Page Body */}
          <div className="relative z-10 min-h-0 flex-1 overflow-y-auto pr-1">
          {/* Centered Content Container */}
          <div className={`mx-auto max-w-[1040px] ${activeTab === "ghost" && !selectedPoolAddress ? "pb-0" : "pb-6"}`}>
            {selectedPoolAddress ? (
              <PoolDetailView
                address={selectedPoolAddress}
                onBack={() => setSelectedPoolAddress(null)}
                onAskGhost={(p) => {
                  setSelectedPoolAddress(null);
                  executeBacktest(p);
                }}
              />
            ) : (
              <>
            {/* ================= TAB: OVERVIEW ================= */}
            {activeTab === "overview" && subTab === "pulse" && (
              <div className="space-y-6">
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2">
                      <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-[28px]">
                        Solana Long-Tail Market Overview
                      </h1>
                      <p className="max-w-xl text-[13px] leading-relaxed text-slate-500">
                        Live point-in-time analytics across active survivors, dead pools, and LP removal
                        events.{" "}
                        <CoinGeckoAttribution className="ml-1" />
                      </p>
                    </div>

                    <div
                      role="group"
                      aria-label="Timeframe filter"
                      className="flex shrink-0 items-center gap-1 rounded-full border border-slate-200/90 bg-white p-1 text-xs font-medium shadow-xs"
                    >
                      {(
                        [
                          ["24h", "24H"],
                          ["7d", "7D"],
                          ["30d", "30D"],
                          ["all", "ALL"],
                        ] as const
                      ).map(([win, label]) => (
                        <button
                          key={win}
                          type="button"
                          onClick={() => {
                            setOverviewWindow(win);
                            refreshPools(win).catch(() => {});
                          }}
                          className={`rounded-full px-3.5 py-1.5 transition ${
                            overviewWindow === win
                              ? "active-pill"
                              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1.5">
                    {poolsLoading ? (
                      <>
                        <Skeleton className="h-7 w-28 rounded-full" />
                        <Skeleton className="h-7 w-24 rounded-full" />
                        <Skeleton className="h-7 w-32 rounded-full" />
                      </>
                    ) : (
                      <>
                        <StatPill value={poolStats.totalPools} label="Solana pools" />
                        <StatPill value={poolStats.activePools} label="active" />
                        <StatPill value={poolStats.deadOrRuggedPools} label="dead / rugged" />
                      </>
                    )}
                  </div>
                </section>

                {poolsLoading ? (
                  <section className="grid gap-6 md:grid-cols-2">
                    {[0, 1, 2, 3].map((idx) => (
                      <div
                        key={idx}
                        className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs"
                      >
                        <div className="mb-4 flex items-baseline justify-between">
                          <Skeleton className="h-7 w-24" />
                          <Skeleton className="h-3 w-20" />
                        </div>
                        <Skeleton className="mb-4 h-44 w-full rounded-xl" />
                        <Skeleton className="mb-2 h-4 w-44" />
                        <Skeleton className="h-3 w-5/6" />
                      </div>
                    ))}
                  </section>
                ) : (
                <section className="grid gap-6 md:grid-cols-2">
                  <AnalyticsCard
                    metric={`${
                      poolStats.totalPools > 0
                        ? Math.round((poolStats.activePools / poolStats.totalPools) * 100)
                        : 0
                    }%`}
                    metricLabel="survival rate"
                    title="Pool Survival & Rug Rate"
                    description="Live breakdown of active vs. dead and LP-rugged Solana pools ingested from CoinGecko."
                    bannerClass="from-sky-50/90 via-slate-50/60 to-white"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analyticsCharts.survivalSeries}
                        margin={{ top: 8, right: 8, bottom: 0, left: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(15,23,42,0.06)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: "#64748b", fontWeight: 500 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          width={26}
                          tick={{ fontSize: 10, fill: "#94a3b8" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: "rgba(15,23,42,0.03)" }}
                          contentStyle={{
                            fontSize: 12,
                            borderRadius: 10,
                            borderColor: "#e2e8f0",
                            boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                          }}
                        />
                        <Bar dataKey="value" barSize={44} radius={[8, 8, 2, 2]}>
                          {analyticsCharts.survivalSeries.map((entry, idx) => (
                            <Cell
                              key={idx}
                              fill={
                                entry.label === "Active"
                                  ? "#10b981"
                                  : entry.label === "Dead"
                                  ? "#f59e0b"
                                  : "#f43f5e"
                              }
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </AnalyticsCard>

                  <AnalyticsCard
                    metric={formatCompactUsd(poolStats.totalReserveUsd)}
                    metricLabel="total LP"
                    title="Top Pools by Reserve Depth"
                    description="Current USD liquidity reserves across top tracked Solana DEX pools on Raydium, Orca, and Pump.fun."
                    bannerClass="from-emerald-50/85 via-slate-50/60 to-white"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analyticsCharts.topPoolsSeries}
                        margin={{ top: 8, right: 8, bottom: 0, left: 4 }}
                      >
                        <defs>
                          <linearGradient id="lpGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#10b981" stopOpacity={0.95} />
                            <stop offset="100%" stopColor="#059669" stopOpacity={0.6} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(15,23,42,0.06)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10, fill: "#64748b", fontWeight: 500 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={formatCompactUsd}
                          width={49}
                          tick={{ fontSize: 10, fill: "#94a3b8" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: "rgba(15,23,42,0.03)" }}
                          formatter={(v: number) => [formatCompactUsd(v), "Reserve"]}
                          contentStyle={{
                            fontSize: 12,
                            borderRadius: 10,
                            borderColor: "#e2e8f0",
                            boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                          }}
                        />
                        <Bar dataKey="value" barSize={30} fill="url(#lpGrad)" radius={[8, 8, 2, 2]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </AnalyticsCard>

                  <AnalyticsCard
                    metric={formatCompactUsd(poolStats.totalVolume24h)}
                    metricLabel="16h volume"
                    title="On-Chain DEX Volume Trend"
                    description="Aggregated hourly swap volume across all tracked Solana pools from CoinGecko OHLCV candles."
                    bannerClass="from-amber-50/85 via-slate-50/60 to-white"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart
                        data={analyticsCharts.volumeSeries}
                        margin={{ top: 8, right: 8, bottom: 0, left: 4 }}
                      >
                        <defs>
                          <linearGradient id="volGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.42} />
                            <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(15,23,42,0.06)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 10, fill: "#64748b" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={formatCompactUsd}
                          width={49}
                          tick={{ fontSize: 10, fill: "#94a3b8" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          formatter={(v: number) => [formatCompactUsd(v), "Volume"]}
                          contentStyle={{
                            fontSize: 12,
                            borderRadius: 10,
                            borderColor: "#e2e8f0",
                            boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="value"
                          stroke="#d97706"
                          fill="url(#volGrad)"
                          strokeWidth={2.5}
                          activeDot={{ r: 4, fill: "#d97706", stroke: "#fff", strokeWidth: 2 }}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </AnalyticsCard>

                  <AnalyticsCard
                    metric={`${poolStats.totalLiqEvents}`}
                    metricLabel="LP events"
                    title="LP Add vs. Remove Flow"
                    description="Tracks CoinGecko liquidity_events to spot sudden LP removals before they bypass your stop-loss."
                    bannerClass="from-rose-50/85 via-slate-50/60 to-white"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={analyticsCharts.liquidityFlowSeries}
                        margin={{ top: 8, right: 8, bottom: 0, left: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(15,23,42,0.06)" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 11, fill: "#64748b", fontWeight: 500 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tickFormatter={formatCompactUsd}
                          width={49}
                          tick={{ fontSize: 10, fill: "#94a3b8" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: "rgba(15,23,42,0.03)" }}
                          formatter={(v: number) => [formatCompactUsd(v), "USD Flow"]}
                          contentStyle={{
                            fontSize: 12,
                            borderRadius: 10,
                            borderColor: "#e2e8f0",
                            boxShadow: "0 4px 12px rgba(15,23,42,0.08)",
                          }}
                        />
                        <Bar dataKey="value" barSize={56} radius={[8, 8, 2, 2]}>
                          {analyticsCharts.liquidityFlowSeries.map((entry, idx) => (
                            <Cell
                              key={idx}
                              fill={entry.label === "LP Add" ? "#10b981" : "#f43f5e"}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </AnalyticsCard>
                </section>
                )}
              </div>
            )}

            {activeTab === "overview" && subTab === "dexes" && (
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <h1 className="text-xl font-bold text-slate-900">DEX Breakdown</h1>
                <div className="mt-1 mb-5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-slate-500">
                    Pool counts, surviving vs. dead/rugged ratio, and total liquidity grouped by Solana DEX.
                  </p>
                  <CoinGeckoAttribution />
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {dexBreakdown.map((d) => {
                    const rugRate =
                      d.totalPools > 0 ? Math.round((d.deadOrRugged / d.totalPools) * 100) : 0;
                    return (
                      <div
                        key={d.dex}
                        className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-4"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-slate-900">{d.dex}</span>
                          <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                            {d.totalPools} pools
                          </span>
                        </div>
                        <div className="mt-3 text-2xl font-bold text-slate-900">
                          {formatCompactUsd(d.reserveUsd)}
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-slate-200/70 pt-2.5 text-xs">
                          <span className="text-emerald-700">{d.active} active</span>
                          <span className="text-rose-600">{rugRate}% dead/rugged</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ================= TAB: GHOST ================= */}
            {activeTab === "ghost" && subTab === "chat" && (
              <div className="mx-auto flex h-[calc(100dvh-96px)] w-full max-w-[760px] flex-col sm:h-[calc(100dvh-110px)]">
                <div className="flex-1 space-y-5 overflow-y-auto pr-1 pb-4">
                  {chatMessages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center text-center">
                      <img
                        src="/ghostpool-icon.svg"
                        alt="Ghost"
                        className="mb-4 h-14 w-14 rounded-2xl border border-slate-200 shadow-xs"
                      />
                      <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                        Ask Ghost anything about Solana coins
                      </h1>
                    </div>
                  ) : (
                    chatMessages.map((msg, msgIdx) =>
                      msg.role === "user" ? (
                        <div
                          key={msg.id}
                          className={
                            msgIdx > 0 ? "mt-7 border-t border-slate-200/70 pt-7" : undefined
                          }
                        >
                          <div className="flex justify-end">
                            <div className="max-w-[85%] rounded-xl bg-slate-900 px-4 py-2.5 text-[13px] leading-relaxed text-white shadow-xs sm:max-w-[58%]">
                              {msg.text}
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div key={msg.id} className="min-w-0 space-y-3">
                          {msg.error ? (
                            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-700">
                              {msg.error}
                            </div>
                          ) : (
                            <>
                              <div className="pt-0.5">
                                {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                                  <div className="mb-2.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedTools((prev) => ({
                                          ...prev,
                                          [msg.id]: !prev[msg.id],
                                        }))
                                      }
                                      className="inline-flex items-center gap-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:text-slate-900"
                                    >
                                      <Check className="h-3 w-3 text-emerald-500" />
                                      <span>
                                        Used {msg.toolsUsed.length}{" "}
                                        {msg.toolsUsed.length === 1 ? "tool" : "tools"}
                                      </span>
                                      <ChevronDown
                                        className={`h-3 w-3 transition-transform ${
                                          expandedTools[msg.id] ? "rotate-180" : ""
                                        }`}
                                      />
                                    </button>
                                    {expandedTools[msg.id] && (
                                      <div className="mt-2 space-y-1 border-l border-slate-200 pl-3">
                                        {msg.toolsUsed.map((t) => (
                                          <div
                                            key={t}
                                            className="flex items-center gap-2 text-[11px] text-slate-500"
                                          >
                                            <Check className="h-3 w-3 text-emerald-500" />
                                            <span>{formatToolLabel(t)}</span>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                                  <div className="space-y-2.5 text-[13.5px] leading-relaxed text-slate-700">
                                    <ReactMarkdown
                                      remarkPlugins={[remarkGfm]}
                                      components={{
                                        h1: ({ children }) => (
                                          <h1 className="text-base font-bold text-slate-900">{children}</h1>
                                        ),
                                        h2: ({ children }) => (
                                          <h2 className="pt-1 text-sm font-bold text-slate-900">{children}</h2>
                                        ),
                                        h3: ({ children }) => (
                                          <h3 className="pt-1 text-[13px] font-semibold text-slate-900">{children}</h3>
                                        ),
                                        p: ({ children }) => <p className="leading-relaxed">{children}</p>,
                                        ul: ({ children }) => (
                                          <ul className="list-disc space-y-1 pl-5">{children}</ul>
                                        ),
                                        ol: ({ children }) => (
                                          <ol className="list-decimal space-y-1 pl-5">{children}</ol>
                                        ),
                                        strong: ({ children }) => (
                                          <strong className="font-semibold text-slate-900">{children}</strong>
                                        ),
                                        code: ({ children }) => (
                                          <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-800">
                                            {children}
                                          </code>
                                        ),
                                        table: ({ children }) => (
                                          <div className="overflow-x-auto rounded-xl border border-slate-200">
                                            <table className="w-full text-left text-xs">{children}</table>
                                          </div>
                                        ),
                                        thead: ({ children }) => (
                                          <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                                            {children}
                                          </thead>
                                        ),
                                        th: ({ children }) => (
                                          <th className="px-3 py-2 font-semibold">{children}</th>
                                        ),
                                        td: ({ children }) => (
                                          <td className="border-t border-slate-100 px-3 py-2">{children}</td>
                                        ),
                                        a: ({ href, children }) => (
                                          <a
                                            href={href}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="font-medium text-sky-600 underline hover:text-sky-700"
                                          >
                                            {children}
                                          </a>
                                        ),
                                      }}
                                    >
                                      {msg.text}
                                    </ReactMarkdown>
                                  </div>
                                </div>
                                {msg.blinkAlerts && msg.blinkAlerts.length > 0 && (
                                  <div className="space-y-2">
                                    {msg.blinkAlerts.map((a) => (
                                      <div
                                        key={a.id}
                                        className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-xs"
                                      >
                                        <div>
                                          <button
                                            type="button"
                                            onClick={() => setSelectedPoolAddress(a.poolAddress)}
                                            className="font-semibold text-slate-900 hover:text-sky-600 hover:underline"
                                          >
                                            {a.poolName}
                                          </button>
                                          <div className="text-slate-500">
                                            Reserve: ${Math.round(a.reserveUsd).toLocaleString()}
                                          </div>
                                        </div>
                                        <a
                                          href={a.blinkUrl}
                                          target="_blank"
                                          rel="noreferrer"
                                          className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
                                        >
                                          Open Blink <ExternalLink className="h-3 w-3" />
                                        </a>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {msg.result && (
                                  <GhostResultMessage
                                    res={msg.result}
                                    watching={watching}
                                    alerts={alerts}
                                    onDeploy={() => triggerWatcher(msg.result!.strategyId)}
                                    onSelectPool={(addr) => setSelectedPoolAddress(addr)}
                                  />
                                )}
                                <div className="flex items-center gap-1 pt-0.5">
                                  <button
                                    type="button"
                                    title="Copy response"
                                    onClick={() => handleCopyMessage(msg.id, msg.text)}
                                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                                  >
                                    {copiedMsgId === msg.id ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    title="Good response"
                                    onClick={() => handleRateMessage(msgIdx, "good")}
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition ${
                                      msgFeedback[msg.id] === "good"
                                        ? "bg-emerald-50 text-emerald-600"
                                        : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    }`}
                                  >
                                    <ThumbsUp className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Bad response"
                                    onClick={() => handleRateMessage(msgIdx, "bad")}
                                    className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition ${
                                      msgFeedback[msg.id] === "bad"
                                        ? "bg-rose-50 text-rose-600"
                                        : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                                    }`}
                                  >
                                    <ThumbsDown className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </>
                            )}
                        </div>
                      )
                    )
                  )}

                  {loading && (
                    <div className="space-y-2.5 pt-1">
                      <div className="flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                        <span className="thinking-shimmer text-xs font-medium">
                          {thinkingLabel}
                        </span>
                      </div>
                      {liveTools.length > 0 && (
                        <div className="space-y-1.5 border-l border-slate-200 pl-3">
                          {liveTools.map((t) => (
                            <div
                              key={t.id}
                              className="flex items-center gap-2 text-[11px] text-slate-500"
                            >
                              {t.status === "running" ? (
                                <Loader2 className="h-3 w-3 animate-spin text-blue-500" />
                              ) : (
                                <Check className="h-3 w-3 text-emerald-500" />
                              )}
                              <span
                                className={
                                  t.status === "running"
                                    ? "thinking-shimmer font-medium"
                                    : "text-slate-500"
                                }
                              >
                                {formatToolLabel(t.name)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="space-y-2 pt-1">
                        <Skeleton className="h-3 w-3/4" />
                        <Skeleton className="h-3 w-1/2" />
                      </div>
                    </div>
                  )}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    executeBacktest(prompt);
                  }}
                  className="mt-2 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-sm"
                >
                  <textarea
                    rows={2}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        executeBacktest(prompt);
                      }
                    }}
                    placeholder="Ask anything in plain English — e.g. 'Do I make money buying brand new coins and selling at 2x?'"
                    className="w-full resize-none bg-transparent px-1 text-[13px] text-slate-900 placeholder-slate-400 focus:outline-none"
                  />
                  <div className="mt-1.5 flex items-center justify-between">
                    <div>
                      {chatMessages.length > 0 && (
                        <button
                          type="button"
                          onClick={() => startNewChatSession()}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Plus className="h-3 w-3" />
                          New chat
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      disabled={loading || !prompt.trim()}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-white transition hover:bg-slate-800 disabled:opacity-40"
                      title="Send to Ghost"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === "ghost" && subTab === "history" && (
              <StrategyHistoryView
                savedStrategies={savedStrategies}
                filter={historyFilter}
                search={historySearch}
                watching={watching}
                onFilterChange={setHistoryFilter}
                onSearchChange={setHistorySearch}
                onNewStrategy={() => setSubTab("chat")}
                onToggleWatcher={handleToggleStrategyWatcher}
                onDeleteStrategy={handleDeleteStrategy}
                onScanNow={triggerWatcher}
                onOpenInChat={(msgs) => startNewChatSession(msgs)}
              />
            )}

            {activeTab === "ghost" && subTab === "tools" && (() => {
              const filteredPlugins = pluginsList.filter(
                (p) => pluginFilter === "all" || p.pluginType === pluginFilter
              );

              return (
                <div className="space-y-6">
                  {/* Header + Add Button */}
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                        Plugins
                      </h1>
                      <p className="mt-1 text-xs text-slate-500">
                        Connectors, skills, and combined capabilities active in Ghost.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAddPluginOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-slate-800"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add Plugin
                    </button>
                  </div>

                  {/* Filter Pills */}
                  <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1 text-xs shadow-2xs">
                    {(
                      [
                        ["all", "All"],
                        ["connector", "Connectors"],
                        ["skill", "Skills"],
                        ["connector+skill", "Connector + Skill"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setPluginFilter(key)}
                        className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                          pluginFilter === key
                            ? "active-pill"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* 2-Column Plugin Grid */}
                  <div className="grid gap-4 md:grid-cols-2">
                    {filteredPlugins.map((p) => {
                      const iconBox =
                        p.pluginType === "connector+skill"
                          ? "bg-purple-50 text-purple-600 ring-purple-200/70"
                          : p.pluginType === "skill"
                          ? "bg-amber-50 text-amber-600 ring-amber-200/70"
                          : "bg-sky-50 text-sky-600 ring-sky-200/70";

                      return (
                        <div
                          key={p.id}
                          className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs transition ${
                            p.enabled
                              ? "border-slate-200/90"
                              : "border-slate-200/60 opacity-65"
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ${iconBox}`}
                                >
                                  {p.pluginType === "skill" ? (
                                    <Sparkles className="h-4 w-4" />
                                  ) : p.pluginType === "connector+skill" ? (
                                    <Layers className="h-4 w-4" />
                                  ) : (
                                    <Plug className="h-4 w-4" />
                                  )}
                                </div>
                                <div>
                                  <div className="text-sm font-semibold text-slate-900">
                                    {p.name}
                                  </div>
                                  <span className="text-[11px] font-medium text-slate-400">
                                    {p.pluginType === "connector+skill"
                                      ? "Connector + Skill"
                                      : p.pluginType === "skill"
                                      ? "Skill"
                                      : "Connector"}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                role="switch"
                                aria-checked={p.enabled}
                                onClick={() => handleTogglePlugin(p.id, !p.enabled)}
                                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                                  p.enabled
                                    ? "bg-[#1456d0] dark:bg-blue-500"
                                    : "bg-slate-200 dark:bg-[#2a3342]"
                                }`}
                              >
                                <span
                                  className={`pointer-events-none block h-5 w-5 rounded-full bg-[#ffffff] shadow-xs transition-transform ${
                                    p.enabled ? "translate-x-5" : "translate-x-0"
                                  }`}
                                />
                              </button>
                            </div>

                            <p className="mt-3 text-xs leading-relaxed text-slate-500">
                              {p.description}
                            </p>
                          </div>

                          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${
                                  p.enabled ? "bg-emerald-500" : "bg-slate-300"
                                }`}
                              />
                              <span>{p.enabled ? "Active" : "Disabled"}</span>
                              {p.toolNames.length > 0 && (
                                <span>· {p.toolNames.length} tool{p.toolNames.length > 1 ? "s" : ""}</span>
                              )}
                            </div>
                            {p.kind === "http" && (
                              <button
                                type="button"
                                onClick={() => handleDeletePlugin(p.id)}
                                className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Remove
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* ================= TAB: OVERVIEW POOLS ================= */}
            {activeTab === "overview" && subTab === "pools" && (() => {
              const q = ledgerSearch.trim().toLowerCase();
              const filteredPools = poolsList.filter((p) => {
                if (ledgerStatus === "active" && p.status !== "active") return false;
                if (ledgerStatus === "dead_rugged" && p.status === "active") return false;
                if (!q) return true;
                return (
                  p.name.toLowerCase().includes(q) ||
                  p.dex.toLowerCase().includes(q) ||
                  p.address.toLowerCase().includes(q)
                );
              });
              const totalPages = Math.max(1, Math.ceil(filteredPools.length / LEDGER_PAGE_SIZE));
              const safePage = Math.min(ledgerPage, totalPages);
              const pagedPools = filteredPools.slice(
                (safePage - 1) * LEDGER_PAGE_SIZE,
                safePage * LEDGER_PAGE_SIZE
              );

              return (
                <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        Point-in-Time Solana Pool Ledger
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500">
                        Live pools ingested from CoinGecko Analyst API ({filteredPools.length} matching).
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 p-1 text-xs">
                      {(
                        [
                          ["all", "All"],
                          ["active", "Active"],
                          ["dead_rugged", "Dead / Rugged"],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setLedgerStatus(key);
                            setLedgerPage(1);
                          }}
                          className={`rounded-full px-3 py-1 font-medium transition ${
                            ledgerStatus === key
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-500 hover:text-slate-900"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative mb-4">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={ledgerSearch}
                      onChange={(e) => {
                        setLedgerSearch(e.target.value);
                        setLedgerPage(1);
                      }}
                      placeholder="Search by token pair, DEX, or pool address..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 text-xs text-slate-900 placeholder-slate-400 focus:border-slate-300 focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 text-slate-400">
                          <th className="py-2.5 font-medium">Pool</th>
                          <th className="py-2.5 font-medium">DEX</th>
                          <th className="py-2.5 font-medium">Initial LP</th>
                          <th className="py-2.5 font-medium">Latest LP</th>
                          <th className="py-2.5 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {pagedPools.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-8 text-center text-slate-400">
                              No pools match your search.
                            </td>
                          </tr>
                        ) : (
                          pagedPools.map((p) => (
                            <tr
                              key={p.address}
                              onClick={() => setSelectedPoolAddress(p.address)}
                              className="cursor-pointer hover:bg-slate-50"
                            >
                              <td className="py-2.5 font-medium text-slate-900">{p.name}</td>
                              <td className="py-2.5 text-slate-500">{p.dex}</td>
                              <td className="py-2.5 text-slate-600">
                                ${Math.round(p.initialReserveUsd).toLocaleString()}
                              </td>
                              <td className="py-2.5 font-medium text-slate-800">
                                ${Math.round(p.latestReserveUsd).toLocaleString()}
                              </td>
                              <td className="py-2.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                    p.status === "active"
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-rose-50 text-rose-700"
                                  }`}
                                >
                                  {p.status !== "active" && <ShieldAlert className="h-3 w-3" />}
                                  {p.status}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                    <span>
                      Page {safePage} of {totalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                        className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => setLedgerPage((p) => Math.min(totalPages, p + 1))}
                        className="rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </section>
              );
            })()}

            {/* ================= TAB: ALERTS ================= */}
            {activeTab === "alerts" && subTab === "alerts" && (
              <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-xs">
                <h2 className="text-lg font-bold text-slate-900">Active Alerts</h2>
                <p className="mt-1 mb-4 text-xs text-slate-500">
                  Real-time pool alerts triggered by Ghost strategy watchers.
                </p>
                {alerts.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
                    No alerts triggered yet. Ask Ghost to deploy a watcher on a strategy.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {alerts.map((a) => (
                      <div
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedPoolAddress(a.poolAddress)}
                            className="text-sm font-medium text-slate-900 hover:text-sky-600 hover:underline"
                          >
                            {a.poolName}
                          </button>
                          <div className="truncate text-xs text-slate-500">{a.poolAddress}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedPoolAddress(a.poolAddress)}
                          className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white"
                        >
                          Open Pool
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}
              </>
            )}
          </div>
          </div>
        </div>

        {/* Right Floating Wallet Card */}
        {walletOpen && <WalletCard onClose={() => setWalletOpen(false)} />}
      </div>

      {/* Add Plugin Modal */}
      {addPluginOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 px-4 backdrop-blur-[2px]"
          onClick={() => setAddPluginOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-base font-bold text-slate-900">Add Plugin</h2>
            <p className="mt-1 mb-4 text-xs text-slate-500">
              Choose whether this plugin adds a Connector, a Skill, or both.
            </p>

            <div className="mb-4 grid grid-cols-3 gap-1 rounded-full border border-slate-200 bg-slate-50 p-1 text-[11px] font-medium">
              {(
                [
                  ["connector", "Connector"],
                  ["skill", "Skill"],
                  ["connector+skill", "Both"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setPluginType(val)}
                  className={`rounded-full py-1.5 transition ${
                    pluginType === val
                      ? "bg-white text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-900"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <form onSubmit={handleAddPlugin} className="space-y-3">
              <input
                value={pluginName}
                onChange={(e) => setPluginName(e.target.value)}
                placeholder="Plugin name (e.g. Whale Tracker)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
              />
              <input
                value={pluginDesc}
                onChange={(e) => setPluginDesc(e.target.value)}
                placeholder="Short description"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
              />
              {pluginType !== "skill" && (
                <input
                  value={pluginUrl}
                  onChange={(e) => setPluginUrl(e.target.value)}
                  placeholder="Connector endpoint URL (https://...)"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
                />
              )}
              {pluginType !== "connector" && (
                <textarea
                  rows={3}
                  value={pluginSkill}
                  onChange={(e) => setPluginSkill(e.target.value)}
                  placeholder="Skill instructions injected into Ghost when enabled..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:outline-none"
                />
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddPluginOpen(false)}
                  className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Save Plugin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Settings Popover (Top-Right) */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="fixed top-[68px] right-3 left-3 mx-auto w-auto max-w-[360px] rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:top-[74px] sm:right-4 sm:left-auto sm:mx-0 sm:w-[360px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Settings</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 hover:text-slate-700"
              >
                ESC
              </button>
            </div>

            <div className="space-y-4">
              {/* Theme */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-slate-900">Appearance</div>
                  <div className="text-[11px] text-slate-500">Light, Dark, or System</div>
                </div>
                <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-1 text-[11px] font-medium">
                  {(["light", "dark", "system"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateSettings({ theme: m })}
                      className={`rounded-full px-3 py-1 capitalize transition ${
                        theme === m
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              {/* Slippage */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <div>
                  <div className="text-xs font-semibold text-slate-900">Slippage</div>
                  <div className="text-[11px] text-slate-500">Jupiter tolerance</div>
                </div>
                <div className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 p-1 text-[11px] font-medium">
                  {[
                    [50, "0.5%"],
                    [150, "1.5%"],
                    [300, "3%"],
                  ].map(([bps, label]) => (
                    <button
                      key={bps}
                      type="button"
                      onClick={() => updateSettings({ slippageBps: Number(bps) })}
                      className={`rounded-full px-2.5 py-1 transition ${
                        slippageBps === bps
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-500 hover:text-slate-900"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Quick-Search Modal */}
      {searchOpen && (() => {
        const q = globalQuery.trim().toLowerCase();
        const navOptions: Array<{
          label: string;
          group: string;
          tab: ActiveTab;
          sub: SubTab;
        }> = [
          { label: "Pulse (Analytics)", group: "Overview", tab: "overview", sub: "pulse" },
          { label: "Pools (Ledger)", group: "Overview", tab: "overview", sub: "pools" },
          { label: "DEXes Breakdown", group: "Overview", tab: "overview", sub: "dexes" },
          { label: "Ghost Chat", group: "Ghost", tab: "ghost", sub: "chat" },
          { label: "Strategy", group: "Ghost", tab: "ghost", sub: "history" },
          { label: "Ghost Plugins", group: "Ghost", tab: "ghost", sub: "tools" },
          { label: "Alerts", group: "Alerts", tab: "alerts", sub: "alerts" },
        ];
        const matchingNav = navOptions.filter(
          (n) =>
            !q ||
            n.label.toLowerCase().includes(q) ||
            n.group.toLowerCase().includes(q)
        );
        const matchingPools = poolsList
          .filter(
            (p) =>
              !q ||
              p.name.toLowerCase().includes(q) ||
              p.dex.toLowerCase().includes(q) ||
              p.address.toLowerCase().includes(q)
          )
          .slice(0, 6);
        const matchingRuns = savedStrategies
          .filter((s) => !q || s.prompt.toLowerCase().includes(q))
          .slice(0, 3);

        return (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/25 px-3 pt-12 backdrop-blur-[2px] sm:px-4 sm:pt-24"
            onClick={() => setSearchOpen(false)}
          >
            <div
              className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
                <Search className="h-4 w-4 text-slate-400" />
                <input
                  autoFocus
                  value={globalQuery}
                  onChange={(e) => setGlobalQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setSearchOpen(false);
                  }}
                  placeholder="Jump to page, search Solana pools, or past Ghost runs..."
                  className="flex-1 bg-transparent text-sm text-slate-900 placeholder-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-400 hover:text-slate-700"
                >
                  ESC
                </button>
              </div>

              <div className="max-h-80 space-y-4 overflow-y-auto p-3">
                {matchingNav.length > 0 && (
                  <div>
                    <div className="mb-1.5 px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Navigation
                    </div>
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                      {matchingNav.map((n) => (
                        <button
                          key={`${n.tab}-${n.sub}`}
                          type="button"
                          onClick={() => {
                            setSelectedPoolAddress(null);
                            setActiveTab(n.tab);
                            setSubTab(n.sub);
                            setSearchOpen(false);
                          }}
                          className="flex items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-slate-50"
                        >
                          <span className="font-medium text-slate-900">{n.label}</span>
                          <span className="text-[10px] text-slate-400">{n.group}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {matchingPools.length > 0 && (
                  <div>
                    <div className="mb-1.5 px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Solana Pools
                    </div>
                    <div className="space-y-1">
                      {matchingPools.map((p) => (
                        <button
                          key={p.address}
                          type="button"
                          onClick={() => {
                            setSelectedPoolAddress(p.address);
                            setSearchOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-slate-50"
                        >
                          <div>
                            <div className="font-semibold text-slate-900">{p.name}</div>
                            <div className="text-[11px] text-slate-400">{p.dex}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-slate-600">
                              {formatCompactUsd(p.latestReserveUsd)}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                                p.status === "active"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : "bg-rose-50 text-rose-700"
                              }`}
                            >
                              {p.status}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {matchingRuns.length > 0 && (
                  <div>
                    <div className="mb-1.5 px-2 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Saved Ghost Runs
                    </div>
                    <div className="space-y-1">
                      {matchingRuns.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            setChatMessages([
                              { id: crypto.randomUUID(), role: "user", text: s.prompt },
                              {
                                id: crypto.randomUUID(),
                                role: "assistant",
                                text: s.diagnosis.summary,
                                toolsUsed: ["run_backtest"],
                                result: s,
                              },
                            ]);
                            setActiveTab("ghost");
                            setSubTab("chat");
                            setSearchOpen(false);
                          }}
                          className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition hover:bg-slate-50"
                        >
                          <span className="truncate font-medium text-slate-800">{s.prompt}</span>
                          <span className="ml-2 shrink-0 text-[11px] text-emerald-600">
                            {s.tunedReality.totalReturnPct}%
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {matchingNav.length === 0 && matchingPools.length === 0 && matchingRuns.length === 0 && (
                  <div className="py-8 text-center text-xs text-slate-400">
                    No matching pages, pools, or saved runs.
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

function AnalyticsCard({
  metric,
  metricLabel,
  title,
  bannerClass,
  children,
}: {
  metric: string;
  metricLabel: string;
  title: string;
  description?: string;
  bannerClass: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[325px] flex-col justify-between rounded-2xl border border-slate-200/90 bg-white px-4 pt-3 pb-4 shadow-xs transition hover:border-slate-300 hover:shadow-sm">
      <div
        className={`relative mb-3 flex h-[272px] flex-col justify-between rounded-xl border border-slate-100 bg-gradient-to-b ${bannerClass} px-2.5 pt-2.5 pb-1.5`}
      >
        <div className="flex items-baseline gap-1.5 px-1.5">
          <span className="text-xl font-bold tracking-tight text-slate-900">
            {metric}
          </span>
          <span className="text-[11px] font-medium text-slate-500">{metricLabel}</span>
        </div>
        <div className="h-[222px] w-full">{children}</div>
      </div>

      <div className="px-0.5">
        <h2 className="text-[15px] font-semibold text-slate-900">{title}</h2>
      </div>
    </div>
  );
}

function TopPill({
  icon,
  label,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium transition sm:gap-2 sm:px-5 sm:py-2.5 sm:text-[13px] ${
        active
          ? "active-pill"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function StatPill({ value, label }: { value: number; label: string }) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs shadow-xs">
      <span className="font-semibold text-slate-900">{value}</span>
      <span className="text-slate-500">{label}</span>
    </div>
  );
}
