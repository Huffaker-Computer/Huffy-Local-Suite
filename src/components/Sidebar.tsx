import { useState } from "react";
import {
  BookOpen, Bot, FileText, MessageSquare, Plus, Puzzle, Search, Settings, Trash2, X,
} from "lucide-react";
import { useAppStore } from "../store/appStore";
import { formatDate } from "../lib/types";
import type { View } from "../store/appStore";

const NAV: { view: View; label: string; icon: typeof MessageSquare }[] = [
  { view: "chat", label: "Chat", icon: MessageSquare },
  { view: "models", label: "Models", icon: Bot },
  { view: "documents", label: "Documents", icon: FileText },
  { view: "personas", label: "Personas", icon: BookOpen },
  { view: "mcp", label: "MCP & Tools", icon: Puzzle },
  { view: "settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const {
    view, setView, conversations, activeConversationId, selectConversation,
    newConversation, removeConversation, searchQuery, runSearch, searchResults,
  } = useAppStore();
  const [showSearch, setShowSearch] = useState(false);

  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-black/10 dark:border-white/10 bg-neutral-100 dark:bg-neutral-900">
      <div className="flex items-center gap-2 px-4 py-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 text-white font-bold">
          H
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">Huffy Local Suite</div>
          <div className="truncate text-xs text-neutral-500">by Huffaker Computer</div>
        </div>
      </div>

      <div className="px-3 pb-2">
        <button
          onClick={() => void newConversation()}
          className="flex w-full items-center gap-2 rounded-lg bg-neutral-900 px-3 py-2 text-sm text-white hover:bg-neutral-700 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
        >
          <Plus size={16} /> New chat
        </button>
      </div>

      <nav className="space-y-0.5 px-3 pb-2">
        {NAV.map(({ view: v, label, icon: Icon }) => (
          <button
            key={v}
            onClick={() => setView(v)}
            className={`flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${
              view === v ? "bg-black/10 dark:bg-white/10 font-medium" : "hover:bg-black/5 dark:hover:bg-white/5"
            }`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </nav>

      <div className="px-3 pb-2">
        <button
          onClick={() => setShowSearch((s) => !s)}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5"
        >
          <Search size={16} /> Search messages
        </button>
        {showSearch && (
          <div className="mt-2">
            <input
              autoFocus
              value={searchQuery}
              onChange={(e) => void runSearch(e.target.value)}
              placeholder="Search all chats…"
              className="w-full rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-1.5 text-sm outline-none"
            />
            {searchQuery && (
              <div className="mt-2 max-h-48 space-y-1 overflow-y-auto">
                {searchResults.length === 0 && <p className="px-1 text-xs text-neutral-500">No results</p>}
                {searchResults.map((r) => (
                  <button
                    key={r.id}
                    onClick={() => void selectConversation(r.conversationId)}
                    className="block w-full rounded-lg px-2 py-1.5 text-left text-xs hover:bg-black/5 dark:hover:bg-white/5"
                  >
                    <span className="line-clamp-2">{r.content}</span>
                    <span className="text-neutral-500">{formatDate(r.createdAt)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        <p className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-neutral-500">Conversations</p>
        {conversations.length === 0 && (
          <p className="px-2 text-sm text-neutral-500">No conversations yet. Start a new chat.</p>
        )}
        <ul className="space-y-0.5">
          {conversations.map((c) => (
            <li key={c.id} className="group relative">
              <button
                onClick={() => void selectConversation(c.id)}
                className={`block w-full rounded-lg px-3 py-2 text-left ${
                  c.id === activeConversationId ? "bg-black/10 dark:bg-white/10" : "hover:bg-black/5 dark:hover:bg-white/5"
                }`}
              >
                <span className="block truncate text-sm font-medium">{c.title}</span>
                <span className="block truncate text-xs text-neutral-500">
                  {c.modelId || "No model"} · {formatDate(c.updatedAt)}
                </span>
                {c.tags.length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {c.tags.map((t) => (
                      <span key={t} className="rounded-full bg-black/10 dark:bg-white/10 px-1.5 py-0.5 text-[10px]">#{t}</span>
                    ))}
                  </span>
                )}
              </button>
              <button
                aria-label="Delete conversation"
                onClick={() => void removeConversation(c.id)}
                className="absolute right-2 top-2 hidden rounded p-1 text-neutral-500 hover:bg-black/10 group-hover:block dark:hover:bg-white/10"
              >
                <Trash2 size={14} />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="border-t border-black/10 dark:border-white/10 px-4 py-2 text-xs text-neutral-500 flex items-center gap-1">
        <X size={12} className="hidden" />
        Local-first · No telemetry · Offline capable
      </div>
    </aside>
  );
}
