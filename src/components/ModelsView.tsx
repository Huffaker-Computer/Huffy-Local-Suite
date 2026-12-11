import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Download, HardDrive, RefreshCw, Search, Trash2 } from "lucide-react";
import { useAppStore } from "../store/appStore";
import { formatBytes } from "../lib/types";
import { OllamaAdapter } from "../lib/engines";
import { downloadHfFile, getHfModelDetail, ggufFiles, searchGgufModels, searchHfModels } from "../lib/huggingface";
import type { HfModel } from "../lib/huggingface";

export function ModelsView() {
  const { models, engines, health, refreshModels, refreshHealth } = useAppStore();
  const [query, setQuery] = useState("");
  const [hfQuery, setHfQuery] = useState("");
  const [hfResults, setHfResults] = useState<HfModel[]>([]);
  const [hfBusy, setHfBusy] = useState(false);
  const [hfError, setHfError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [ggufOnly, setGgufOnly] = useState(true);

  const totalSize = useMemo(() => models.reduce((sum, m) => sum + (m.sizeBytes ?? 0), 0), [models]);
  const filtered = useMemo(
    () => models.filter((m) => !query || m.name.toLowerCase().includes(query.toLowerCase())),
    [models, query],
  );

  async function pullOllama(modelId: string) {
    const engine = engines.find((e) => e.kind === "ollama" && e.enabled) ?? engines[0];
    if (!engine) return;
    setProgress((p) => ({ ...p, [modelId]: "Starting…" }));
    try {
      await new OllamaAdapter(engine).pullModel(modelId, (status, pct) => {
        setProgress((p) => ({ ...p, [modelId]: pct !== undefined ? `${status} (${pct}%)` : status }));
      });
    } catch (e) {
      setProgress((p) => ({ ...p, [modelId]: `Error: ${e instanceof Error ? e.message : String(e)}` }));
      return;
    }
    setProgress((p) => ({ ...p, [modelId]: "Done" }));
    void refreshModels();
  }

  async function deleteModel(engineId: string, modelId: string) {
    const engine = engines.find((e) => e.id === engineId);
    if (!engine) return;
    try {
      if (engine.kind === "ollama") await new OllamaAdapter(engine).deleteModel(modelId);
      else await invoke("delete_local_model", { path: modelId });
    } catch { /* surface via refresh */ }
    void refreshModels();
  }

  async function runHfSearch() {
    setHfBusy(true);
    setHfError(null);
    try {
      const results = ggufOnly ? await searchGgufModels(hfQuery) : await searchHfModels(hfQuery);
      setHfResults(results);
    } catch (e) {
      setHfError(e instanceof Error ? e.message : String(e));
    } finally {
      setHfBusy(false);
    }
  }

  async function downloadFromHf(modelId: string) {
    setProgress((p) => ({ ...p, [modelId]: "Fetching file list…" }));
    try {
      const detail = await getHfModelDetail(modelId);
      const files = ggufFiles(detail);
      const target = files[0];
      if (!target) {
        setProgress((p) => ({ ...p, [modelId]: "No GGUF file in this repo. Pick a GGUF model." }));
        return;
      }
      const path = await downloadHfFile(modelId, target.rfilename, (downloaded, total) => {
        const pct = total ? Math.round((downloaded / total) * 100) : undefined;
        setProgress((p) => ({ ...p, [modelId]: pct !== undefined ? `Downloading ${target.rfilename} (${pct}%)` : `Downloading ${target.rfilename}…` }));
      });
      setProgress((p) => ({ ...p, [modelId]: `Saved to ${path}` }));
      void refreshModels();
    } catch (e) {
      setProgress((p) => ({ ...p, [modelId]: `Error: ${e instanceof Error ? e.message : String(e)}` }));
    }
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-4xl space-y-8">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h1 className="text-xl font-semibold">Model Manager</h1>
            <p className="text-sm text-neutral-500">
              {models.length} model(s) · {formatBytes(totalSize)} on disk · Engines report their own catalogs.
            </p>
          </div>
          <div className="ml-auto flex gap-2">
            <button onClick={() => { void refreshHealth(); void refreshModels(); }} className="flex items-center gap-1.5 rounded-lg border border-black/10 dark:border-white/10 px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5">
              <RefreshCw size={14} /> Refresh
            </button>
          </div>
        </div>

        <section className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {engines.map((e) => (
            <div key={e.id} className="rounded-xl border border-black/10 dark:border-white/10 p-3">
              <p className="text-sm font-medium">{e.name}</p>
              <p className="truncate text-xs text-neutral-500">{e.baseUrl || e.kind}</p>
              <p className="pt-1 text-xs">
                {health[e.id]?.online ? <span className="text-green-600">● Online{health[e.id].version ? ` · ${health[e.id].version}` : ""}</span> : <span className="text-neutral-500">○ Offline</span>}
              </p>
              <p className="text-xs text-neutral-500">{models.filter((m) => m.engineId === e.id).length} model(s)</p>
            </div>
          ))}
        </section>

        <section>
          <div className="flex items-center gap-2 pb-2">
            <HardDrive size={16} />
            <h2 className="font-medium">Installed models</h2>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter models…"
              className="ml-auto w-56 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-1.5 text-sm outline-none"
            />
          </div>
          {filtered.length === 0 && (
            <p className="rounded-xl border border-dashed border-black/15 dark:border-white/15 p-6 text-sm text-neutral-500">
              No models found. Start Ollama and pull a model (e.g. <code>llama3.2</code>), point an engine at LM Studio / vLLM / MLX, or download a GGUF below.
            </p>
          )}
          <ul className="divide-y divide-black/5 dark:divide-white/5 rounded-xl border border-black/10 dark:border-white/10">
            {filtered.map((m) => (
              <li key={`${m.engineId}:${m.id}`} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.name}</p>
                  <p className="truncate text-xs text-neutral-500">
                    {engines.find((e) => e.id === m.engineId)?.name ?? m.engineId}
                    {m.parameterSize ? ` · ${m.parameterSize}` : ""}
                    {m.quantization ? ` · ${m.quantization}` : ""}
                    {m.sizeBytes ? ` · ${formatBytes(m.sizeBytes)}` : ""}
                    {m.supportsVision ? " · vision" : ""}
                    {m.supportsTools ? " · tools" : ""}
                    {m.license ? ` · ${m.license}` : ""}
                  </p>
                </div>
                <button
                  onClick={() => void deleteModel(m.engineId, m.id)}
                  className="rounded-lg p-2 text-neutral-500 hover:bg-red-500/10 hover:text-red-600"
                  aria-label={`Delete ${m.name}`}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="pb-2 font-medium">Pull from Ollama library</h2>
          <div className="flex flex-wrap gap-2">
            {["llama3.2", "qwen2.5", "mistral", "phi3", "llava"].map((name) => (
              <span key={name} className="flex items-center gap-2 rounded-full border border-black/10 dark:border-white/10 px-3 py-1.5 text-sm">
                {name}
                <button onClick={() => void pullOllama(name)} className="flex items-center gap-1 text-xs font-medium hover:underline">
                  <Download size={12} /> Pull
                </button>
                {progress[name] && <span className="text-xs text-neutral-500">{progress[name]}</span>}
              </span>
            ))}
          </div>
        </section>

        <section>
          <h2 className="pb-1 font-medium">Hugging Face Hub</h2>
          <p className="pb-3 text-sm text-neutral-500">
            Browse and download GGUF weights. Model licenses vary — check each model card before use. Gated models need a token in Settings.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-56 flex-1">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
              <input
                value={hfQuery}
                onChange={(e) => setHfQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void runHfSearch(); }}
                placeholder="Search Hugging Face models…"
                className="w-full rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 py-2 pl-9 pr-3 text-sm outline-none"
              />
            </div>
            <label className="flex items-center gap-1.5 text-sm">
              <input type="checkbox" checked={ggufOnly} onChange={(e) => setGgufOnly(e.target.checked)} /> GGUF only
            </label>
            <button onClick={() => void runHfSearch()} disabled={hfBusy} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-black">
              {hfBusy ? "Searching…" : "Search"}
            </button>
          </div>
          {hfError && <p className="pt-2 text-sm text-red-600">{hfError}</p>}
          <ul className="mt-3 space-y-2">
            {hfResults.map((m) => (
              <li key={m.id} className="flex items-center gap-3 rounded-xl border border-black/10 dark:border-white/10 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{m.id}</p>
                  <p className="truncate text-xs text-neutral-500">
                    ↓ {m.downloads.toLocaleString()} · ♥ {m.likes.toLocaleString()}
                    {m.gated ? " · gated" : ""}
                    {m.tags.filter((t) => t.startsWith("license:")).map((t) => ` · ${t.replace("license:", "")}`).join("")}
                  </p>
                  {progress[m.id] && <p className="truncate text-xs text-neutral-500">{progress[m.id]}</p>}
                </div>
                <button onClick={() => void downloadFromHf(m.id)} className="flex shrink-0 items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-sm text-white dark:bg-white dark:text-black">
                  <Download size={14} /> Download GGUF
                </button>
              </li>
            ))}
          </ul>
          {hfResults.length > 0 && (
            <p className="pt-2 text-xs text-neutral-500">Downloads save to your local model folder and appear under llama.cpp after refresh.</p>
          )}
        </section>
      </div>
    </div>
  );
}
