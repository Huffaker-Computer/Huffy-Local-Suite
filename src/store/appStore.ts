import { create } from "zustand";
import type {
  AppSettings, ChatMessage, Conversation, DocumentRecord, EngineConfig,
  EngineHealth, McpServerConfig, ModelInfo, Persona,
} from "../lib/types";
import { DEFAULT_SETTINGS, uid } from "../lib/types";
import * as db from "../lib/db";
import { createAdapter, DEFAULT_ENGINES } from "../lib/engines";

export type View = "chat" | "models" | "documents" | "personas" | "settings" | "mcp";

interface AppState {
  ready: boolean;
  view: View;
  settings: AppSettings;
  engines: EngineConfig[];
  health: Record<string, EngineHealth>;
  models: ModelInfo[];
  conversations: Conversation[];
  activeConversationId: string | null;
  messages: ChatMessage[];
  personas: Persona[];
  documents: DocumentRecord[];
  mcpServers: McpServerConfig[];
  compareMode: boolean;
  compareModelIds: string[];
  searchQuery: string;
  searchResults: ChatMessage[];
  streaming: boolean;

  init: () => Promise<void>;
  setView: (v: View) => void;
  setSettings: (s: Partial<AppSettings>) => Promise<void>;
  refreshHealth: () => Promise<void>;
  refreshModels: () => Promise<void>;
  upsertEngine: (e: EngineConfig) => Promise<void>;
  removeEngine: (id: string) => Promise<void>;
  newConversation: (opts?: Partial<Conversation>) => Promise<Conversation>;
  selectConversation: (id: string) => Promise<void>;
  updateConversation: (c: Conversation) => Promise<void>;
  removeConversation: (id: string) => Promise<void>;
  setMessages: (m: ChatMessage[]) => void;
  addMessage: (m: ChatMessage) => Promise<void>;
  patchMessage: (id: string, patch: Partial<ChatMessage>) => Promise<void>;
  removeMessage: (id: string) => Promise<void>;
  upsertPersona: (p: Persona) => Promise<void>;
  removePersona: (id: string) => Promise<void>;
  setDocuments: (d: DocumentRecord[]) => void;
  setMcpServers: (s: McpServerConfig[]) => void;
  upsertMcpServer: (s: McpServerConfig) => Promise<void>;
  removeMcpServer: (id: string) => Promise<void>;
  setCompareMode: (on: boolean) => void;
  setCompareModelIds: (ids: string[]) => void;
  runSearch: (q: string) => Promise<void>;
  setStreaming: (s: boolean) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  view: "chat",
  settings: DEFAULT_SETTINGS,
  engines: DEFAULT_ENGINES,
  health: {},
  models: [],
  conversations: [],
  activeConversationId: null,
  messages: [],
  personas: [],
  documents: [],
  mcpServers: [],
  compareMode: false,
  compareModelIds: [],
  searchQuery: "",
  searchResults: [],
  streaming: false,

  init: async () => {
    try {
      const [settingsRaw, engines, conversations, personas, documents, mcpServers] = await Promise.all([
        db.getSetting("settings"),
        db.listEngines(),
        db.listConversations(),
        db.listPersonas(),
        db.listDocuments(),
        db.listMcpServers(),
      ]);
      const settings = settingsRaw ? { ...DEFAULT_SETTINGS, ...(JSON.parse(settingsRaw) as Partial<AppSettings>) } : DEFAULT_SETTINGS;
      let finalEngines = engines;
      if (finalEngines.length === 0) {
        finalEngines = DEFAULT_ENGINES;
        for (const e of finalEngines) await db.upsertEngine(e);
      }
      set({
        ready: true, settings, engines: finalEngines, conversations, personas, documents, mcpServers,
        activeConversationId: conversations[0]?.id ?? null,
      });
      if (conversations[0]) await get().selectConversation(conversations[0].id);
    } catch {
      set({ ready: true });
    }
    void get().refreshHealth();
    void get().refreshModels();
  },

  setView: (view) => set({ view }),

  setSettings: async (patch) => {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    try { await db.setSetting("settings", JSON.stringify(settings)); } catch { /* browser mode */ }
  },

  refreshHealth: async () => {
    const engines = get().engines.filter((e) => e.enabled);
    const results = await Promise.all(engines.map(async (e) => {
      try { return await createAdapter(e).health(); }
      catch (err) { return { engineId: e.id, online: false, error: String(err), checkedAt: Date.now() }; }
    }));
    const health: Record<string, EngineHealth> = {};
    for (const h of results) health[h.engineId] = h;
    set({ health });
  },

  refreshModels: async () => {
    const engines = get().engines.filter((e) => e.enabled);
    const all: ModelInfo[] = [];
    for (const e of engines) {
      try { all.push(...(await createAdapter(e).listModels())); } catch { /* engine offline */ }
    }
    set({ models: all });
    const { settings } = get();
    if (!settings.defaultModelId && all[0]) {
      void get().setSettings({ defaultModelId: all[0].id, defaultEngineId: all[0].engineId });
    }
  },

  upsertEngine: async (e) => {
    const engines = [...get().engines.filter((x) => x.id !== e.id), e];
    set({ engines });
    try { await db.upsertEngine(e); } catch { /* browser mode */ }
    void get().refreshHealth();
    void get().refreshModels();
  },

  removeEngine: async (id) => {
    set({ engines: get().engines.filter((e) => e.id !== id) });
    try { await db.deleteEngine(id); } catch { /* browser mode */ }
  },

  newConversation: async (opts) => {
    const { settings, personas } = get();
    const persona = opts?.personaId ? personas.find((p) => p.id === opts.personaId) : undefined;
    const now = Date.now();
    const conv: Conversation = {
      id: uid("conv"),
      title: opts?.title ?? "New chat",
      engineId: opts?.engineId ?? settings.defaultEngineId,
      modelId: opts?.modelId ?? settings.defaultModelId,
      personaId: opts?.personaId,
      systemPrompt: opts?.systemPrompt ?? persona?.systemPrompt,
      temperature: opts?.temperature ?? 0.7,
      topP: opts?.topP ?? 0.9,
      createdAt: now,
      updatedAt: now,
      tags: opts?.tags ?? [],
      folder: opts?.folder,
    };
    try { await db.createConversation(conv); } catch { /* browser mode */ }
    set({ conversations: [conv, ...get().conversations], activeConversationId: conv.id, messages: [], view: "chat" });
    return conv;
  },

  selectConversation: async (id) => {
    let messages: ChatMessage[] = [];
    try { messages = await db.listMessages(id); } catch { /* browser mode */ }
    set({ activeConversationId: id, messages, view: "chat" });
  },

  updateConversation: async (c) => {
    const updated = { ...c, updatedAt: Date.now() };
    set({ conversations: get().conversations.map((x) => (x.id === c.id ? updated : x)) });
    try { await db.updateConversation(updated); } catch { /* browser mode */ }
  },

  removeConversation: async (id) => {
    const conversations = get().conversations.filter((c) => c.id !== id);
    set({
      conversations,
      activeConversationId: get().activeConversationId === id ? (conversations[0]?.id ?? null) : get().activeConversationId,
      messages: get().activeConversationId === id ? [] : get().messages,
    });
    try { await db.deleteConversation(id); } catch { /* browser mode */ }
  },

  setMessages: (messages) => set({ messages }),

  addMessage: async (m) => {
    set({ messages: [...get().messages, m] });
    try { await db.insertMessage(m); } catch { /* browser mode */ }
  },

  patchMessage: async (id, patch) => {
    const messages = get().messages.map((m) => (m.id === id ? { ...m, ...patch } : m));
    set({ messages });
    const msg = messages.find((m) => m.id === id);
    if (msg) { try { await db.updateMessage(msg); } catch { /* browser mode */ } }
  },

  removeMessage: async (id) => {
    set({ messages: get().messages.filter((m) => m.id !== id) });
    try { await db.deleteMessage(id); } catch { /* browser mode */ }
  },

  upsertPersona: async (p) => {
    const personas = [...get().personas.filter((x) => x.id !== p.id), p].sort((a, b) => a.createdAt - b.createdAt);
    set({ personas });
    try { await db.upsertPersona(p); } catch { /* browser mode */ }
  },

  removePersona: async (id) => {
    set({ personas: get().personas.filter((p) => p.id !== id) });
    try { await db.deletePersona(id); } catch { /* browser mode */ }
  },

  setDocuments: (documents) => set({ documents }),
  setMcpServers: (mcpServers) => set({ mcpServers }),

  upsertMcpServer: async (s) => {
    const mcpServers = [...get().mcpServers.filter((x) => x.id !== s.id), s];
    set({ mcpServers });
    try { await db.upsertMcpServer(s); } catch { /* browser mode */ }
  },

  removeMcpServer: async (id) => {
    set({ mcpServers: get().mcpServers.filter((s) => s.id !== id) });
    try { await db.deleteMcpServer(id); } catch { /* browser mode */ }
  },

  setCompareMode: (compareMode) => set({ compareMode }),
  setCompareModelIds: (compareModelIds) => set({ compareModelIds }),

  runSearch: async (q) => {
    set({ searchQuery: q });
    if (!q.trim()) { set({ searchResults: [] }); return; }
    try {
      const results = await db.searchMessages(q.trim());
      set({ searchResults: results });
    } catch { set({ searchResults: [] }); }
  },

  setStreaming: (streaming) => set({ streaming }),
}));
