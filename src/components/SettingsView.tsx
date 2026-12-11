import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { KeyRound, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useAppStore } from "../store/appStore";
import { uid } from "../lib/types";
import type { EngineConfig, EngineKind } from "../lib/types";

const ENGINE_KINDS: { kind: EngineKind; label: string; defaultUrl: string; hint: string }[] = [
  { kind: "ollama", label: "Ollama", defaultUrl: "http://localhost:11434", hint: "Local Ollama daemon" },
  { kind: "openai-compatible", label: "OpenAI-compatible (LM Studio, etc.)", defaultUrl: "http://localhost:1234", hint: "LM Studio, LocalAI, custom servers" },
  { kind: "llama-cpp", label: "llama.cpp server", defaultUrl: "http://localhost:8080", hint: "llama-server with a GGUF model" },
  { kind: "mlx", label: "MLX-LM", defaultUrl: "http://localhost:8080", hint: "Apple Silicon MLX server" },
  { kind: "vllm", label: "vLLM", defaultUrl: "http://localhost:8000", hint: "vLLM OpenAI-compatible server" },
  { kind: "transformers-js", label: "Transformers.js", defaultUrl: "", hint: "In-browser models (WebGPU/WASM)" },
];

export function SettingsView() {
  const store = useAppStore();
  const { settings, engines, health, models, setSettings, upsertEngine, removeEngine, refreshHealth, refreshModels } = store;
  const [hfToken, setHfToken] = useState("");
  const [hfStatus, setHfStatus] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<EngineKind>("openai-compatible");
  const [newUrl, setNewUrl] = useState("http://localhost:1234");
  const [newKey, setNewKey] = useState("");

  async function saveHfToken() {
    setHfStatus("Saving…");
    try {
      await invoke("set_hf_token", { token: hfToken.trim() || null });
      await setSettings({ hfTokenSet: Boolean(hfToken.trim()) });
      setHfToken("");
      setHfStatus("Saved to OS keychain.");
    } catch (e) {
      setHfStatus(`Error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  async function addEngine() {
    const engine: EngineConfig = {
      id: uid("engine"), kind: newKind, name: newName.trim() || ENGINE_KINDS.find((k) => k.kind === newKind)?.label || newKind,
      baseUrl: newUrl.trim().replace(/\/$/, ""), apiKey: newKey.trim() || undefined, enabled: true,
    };
    await upsertEngine(engine);
    setNewName("");
    setNewKey("");
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl space-y-8">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold">Settings</h1>
          <button onClick={() => { void refreshHealth(); void refreshModels(); }} className="ml-auto flex items-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5">
            <RefreshCw size={14} /> Refresh engines & models
          </button>
        </div>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
          <h2 className="pb-3 font-medium">Engines</h2>
          <ul className="space-y-3">
            {engines.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-black/[0.03] dark:bg-white/[0.03] px-3 py-2.5">
                <span className={`h-2 w-2 rounded-full ${health[e.id]?.online ? "bg-green-500" : "bg-neutral-400"}`} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{e.name} <span className="text-xs font-normal text-neutral-500">({e.kind})</span></p>
                  <p className="truncate text-xs text-neutral-500">{e.baseUrl || "in-browser"}{health[e.id]?.error ? ` · ${health[e.id].error}` : ""}</p>
                </div>
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={e.enabled} onChange={(ev) => void upsertEngine({ ...e, enabled: ev.target.checked })} /> Enabled
                </label>
                <input
                  value={e.baseUrl}
                  onChange={(ev) => void upsertEngine({ ...e, baseUrl: ev.target.value })}
                  className="w-52 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-2 py-1 text-xs outline-none"
                  aria-label={`${e.name} base URL`}
                />
                <button onClick={() => void removeEngine(e.id)} className="rounded-lg p-1.5 text-neutral-500 hover:bg-red-500/10 hover:text-red-600" aria-label={`Remove ${e.name}`}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Engine name (optional)" className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
            <select value={newKind} onChange={(e) => { const k = e.target.value as EngineKind; setNewKind(k); setNewUrl(ENGINE_KINDS.find((x) => x.kind === k)?.defaultUrl ?? ""); }} className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none">
              {ENGINE_KINDS.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}
            </select>
            <input value={newUrl} onChange={(e) => setNewUrl(e.target.value)} placeholder="Base URL" className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
            <input value={newKey} onChange={(e) => setNewKey(e.target.value)} placeholder="API key (optional, stored locally)" type="password" className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
          </div>
          <p className="pt-1 text-xs text-neutral-500">{ENGINE_KINDS.find((k) => k.kind === newKind)?.hint}</p>
          <button onClick={() => void addEngine()} className="mt-2 flex items-center gap-1.5 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-black">
            <Plus size={14} /> Add engine
          </button>
        </section>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
          <h2 className="flex items-center gap-2 pb-1 font-medium"><KeyRound size={16} /> Hugging Face token</h2>
          <p className="pb-3 text-sm text-neutral-500">
            Required for gated models. Stored in your OS keychain — never in the database or logs.
            {settings.hfTokenSet ? " A token is currently saved." : ""}
          </p>
          <div className="flex gap-2">
            <input value={hfToken} onChange={(e) => setHfToken(e.target.value)} type="password" placeholder="hf_…" className="min-w-0 flex-1 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
            <button onClick={() => void saveHfToken()} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-black">Save</button>
          </div>
          {hfStatus && <p className="pt-2 text-sm text-neutral-500">{hfStatus}</p>}
        </section>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
          <h2 className="pb-3 font-medium">Defaults & privacy</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Theme
              <select value={settings.theme} onChange={(e) => void setSettings({ theme: e.target.value as AppSettingsTheme })} className="mt-1 w-full rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none">
                <option value="system">System</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
            <label className="text-sm">
              Default model
              <select value={settings.defaultModelId} onChange={(e) => { const m = models.find((x) => x.id === e.target.value); void setSettings({ defaultModelId: e.target.value, defaultEngineId: m?.engineId ?? settings.defaultEngineId }); }} className="mt-1 w-full rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none">
                <option value="">Auto (first available)</option>
                {models.map((m) => <option key={`${m.engineId}:${m.id}`} value={m.id}>{m.name}</option>)}
              </select>
            </label>
          </div>
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.offlineMode} onChange={(e) => void setSettings({ offlineMode: e.target.checked })} />
            Offline mode (only talk to local engines; Hugging Face downloads still available on demand)
          </label>
          <label className="mt-2 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={settings.autoTitle} onChange={(e) => void setSettings({ autoTitle: e.target.checked })} />
            Auto-title chats from the first message
          </label>
          <p className="pt-3 text-xs text-neutral-500">
            Huffy Local Suite by Huffaker Computer. No telemetry, no accounts, no cloud calls by default. Your conversations and documents stay on this device.
          </p>
        </section>
      </div>
    </div>
  );
}

type AppSettingsTheme = "light" | "dark" | "system";
