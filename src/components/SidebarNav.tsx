"use client";

import {
  BarChart3,
  Bell,
  ChevronDown,
  Compass,
  Database,
  History,
  MessageSquare,
  Plus,
  Wrench,
  X,
} from "lucide-react";
import type { ActiveTab, ChatSession, SubTab } from "@/types/ghostpool";

interface SidebarNavProps {
  activeTab: ActiveTab;
  subTab: SubTab;
  collapsed?: boolean;
  chatSessions: ChatSession[];
  activeSessionId: string;
  sessionsMenuOpen: boolean;
  onToggleSessionsMenu: () => void;
  onSelectSubTab: (sub: SubTab) => void;
  onSelectSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onNewChat: () => void;
}

/**
 * Shared context-aware sidebar navigation used by both the desktop rail
 * and the mobile slide-over drawer.
 */
export function SidebarNav({
  activeTab,
  subTab,
  collapsed = false,
  chatSessions,
  activeSessionId,
  sessionsMenuOpen,
  onToggleSessionsMenu,
  onSelectSubTab,
  onSelectSession,
  onDeleteSession,
  onNewChat,
}: SidebarNavProps) {
  return (
    <div>
      {!collapsed && (
        <div className="mb-2 px-2 text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
          {activeTab === "overview" && "Analytics"}
          {activeTab === "ghost" && "Agent"}
          {activeTab === "alerts" && "Watchers"}
        </div>
      )}

      {activeTab === "overview" && (
        <nav className="space-y-1">
          <SidebarItem
            icon={<Compass className="h-4 w-4 shrink-0" />}
            label="Pulse"
            collapsed={collapsed}
            active={subTab === "pulse"}
            onClick={() => onSelectSubTab("pulse")}
          />
          <SidebarItem
            icon={<Database className="h-4 w-4 shrink-0" />}
            label="Pools"
            collapsed={collapsed}
            active={subTab === "pools"}
            onClick={() => onSelectSubTab("pools")}
          />
          <SidebarItem
            icon={<BarChart3 className="h-4 w-4 shrink-0" />}
            label="DEXes"
            collapsed={collapsed}
            active={subTab === "dexes"}
            onClick={() => onSelectSubTab("dexes")}
          />
        </nav>
      )}

      {activeTab === "ghost" && (
        <nav className="space-y-1">
          {chatSessions.length > 1 ? (
            <div>
              <button
                type="button"
                onClick={() => {
                  onSelectSubTab("chat");
                  if (!collapsed) onToggleSessionsMenu();
                }}
                title={collapsed ? "Chat" : undefined}
                className={`flex w-full items-center rounded-full py-2 text-xs font-medium transition ${
                  collapsed ? "justify-center px-0" : "justify-between px-3"
                } ${
                  subTab === "chat"
                    ? "active-pill"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <MessageSquare className="h-4 w-4 shrink-0" />
                  {!collapsed && <span>Chat</span>}
                </span>
                {!collapsed && (
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${
                      sessionsMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                )}
              </button>

              {sessionsMenuOpen && !collapsed && (
                <div className="mt-1.5 ml-3 space-y-0.5 border-l border-slate-200/80 pl-2.5">
                  {chatSessions.map((s) => (
                    <div
                      key={s.id}
                      className={`group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 text-[11px] transition ${
                        s.id === activeSessionId && subTab === "chat"
                          ? "bg-slate-100 font-semibold text-slate-900"
                          : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectSession(s.id)}
                        className="min-w-0 flex-1 truncate text-left"
                        title={s.title}
                      >
                        {s.title}
                      </button>
                      <button
                        type="button"
                        title="Delete session"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteSession(s.id);
                        }}
                        className="opacity-70 transition sm:opacity-0 sm:group-hover:opacity-100 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={onNewChat}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-medium text-slate-400 transition hover:bg-slate-50 hover:text-slate-800"
                  >
                    <Plus className="h-3 w-3" />
                    <span>New chat</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <SidebarItem
              icon={<MessageSquare className="h-4 w-4 shrink-0" />}
              label="Chat"
              collapsed={collapsed}
              active={subTab === "chat"}
              onClick={() => onSelectSubTab("chat")}
            />
          )}

          <SidebarItem
            icon={<History className="h-4 w-4 shrink-0" />}
            label="Strategy"
            collapsed={collapsed}
            active={subTab === "history"}
            onClick={() => onSelectSubTab("history")}
          />
          <SidebarItem
            icon={<Wrench className="h-4 w-4 shrink-0" />}
            label="Plugins"
            collapsed={collapsed}
            active={subTab === "tools"}
            onClick={() => onSelectSubTab("tools")}
          />
        </nav>
      )}

      {activeTab === "alerts" && (
        <nav className="space-y-1">
          <SidebarItem
            icon={<Bell className="h-4 w-4 shrink-0" />}
            label="Alerts"
            collapsed={collapsed}
            active={subTab === "alerts"}
            onClick={() => onSelectSubTab("alerts")}
          />
        </nav>
      )}
    </div>
  );
}

/** Single pill item in the sidebar navigation list. */
export function SidebarItem({
  icon,
  label,
  collapsed,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  collapsed?: boolean;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={`flex w-full items-center rounded-full py-2 text-xs font-medium transition ${
        collapsed ? "justify-center px-0" : "gap-2.5 px-3"
      } ${
        active
          ? "active-pill"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      }`}
    >
      {icon}
      {!collapsed && <span>{label}</span>}
    </button>
  );
}
