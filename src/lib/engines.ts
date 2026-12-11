import { invoke } from "@tauri-apps/api/core";
import type { ChatMessage, ChatParams, EngineConfig, EngineHealth, ModelInfo } from "./types";

export interface EngineAdapter {
  config: EngineConfig;
  health(): Promise<EngineHealth>;
  listModels(): Promise<ModelInfo[]>;
  chatStream(
    modelId: string,
    messages: ChatMessage[],
    params: ChatParams,
    onToken: (token: string) => void,
    signal: AbortSignal,
  ): Promise<{ content: string; usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number } }>;
  embeddings?(modelId: string, texts: string[]): Promise<number[][]>;
}

function authHeaders(config: EngineConfig): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (config.apiKey) h["Authorization"] = `Bearer ${config.apiKey}`;
  return h;
}

async function readSseStream(
  response: Response,
  onToken: (token: string) => void,
  signal: AbortSignal,
  parseLine: (line: string) => { token?: string; done?: boolean; usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number } },
): Promise<{ content: string; usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number } }> {
  if (!response.body) throw new Error("Engine returned no response body");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let content = "";
  let usage: { promptTokens?: number; completionTokens?: number; totalTokens?: number } | undefined;
  const onAbort = () => { reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const parsed = parseLine(line);
        if (parsed.token) { content += parsed.token; onToken(parsed.token); }
        if (parsed.usage) usage = parsed.usage;
        if (parsed.done) return { content, usage };
      }
    }
    if (buffer.trim()) {
      const parsed = parseLine(buffer.trim());
      if (parsed.token) { content += parsed.token; onToken(parsed.token); }
      if (parsed.usage) usage = parsed.usage;
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
  return { content, usage };
}

function toOpenAiMessages(messages: ChatMessage[]) {
  return messages.map((m) => {
    if (m.images && m.images.length > 0) {
      return {
        role: m.role === "tool" ? "user" : m.role,
        content: [
          { type: "text", text: m.content },
          ...m.images.map((url) => ({ type: "image_url", image_url: { url } })),
        ],
      };
    }
    return { role: m.role, content: m.content };
  });
}

export class OllamaAdapter implements EngineAdapter {
  config: EngineConfig;
  constructor(config: EngineConfig) { this.config = config; }

  async health(): Promise<EngineHealth> {
    try {
      const res = await fetch(`${this.config.baseUrl}/api/version`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { version?: string };
      return { engineId: this.config.id, online: true, version: data.version, checkedAt: Date.now() };
    } catch (e) {
      return { engineId: this.config.id, online: false, error: e instanceof Error ? e.message : String(e), checkedAt: Date.now() };
    }
  }

  async listModels(): Promise<ModelInfo[]> {
    const res = await fetch(`${this.config.baseUrl}/api/tags`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Ollama list models failed: HTTP ${res.status}`);
    const data = (await res.json()) as { models?: { name: string; size?: number; digest?: string; modified_at?: string; details?: { quantization_level?: string; parameter_size?: string; family?: string } }[] };
    return (data.models ?? []).map((m) => ({
      id: m.name, engineId: this.config.id, name: m.name, sizeBytes: m.size,
      quantization: m.details?.quantization_level, parameterSize: m.details?.parameter_size,
      digest: m.digest, modifiedAt: m.modified_at, source: "ollama" as const,
      supportsStreaming: true,
      supportsVision: /vision|llava|bakllava|moondream|qwen.*vl|llama.*vision/i.test(m.name),
      supportsTools: /llama3|qwen|mistral|hermes|command/i.test(m.name),
    }));
  }

  async chatStream(modelId: string, messages: ChatMessage[], params: ChatParams, onToken: (t: string) => void, signal: AbortSignal) {
    const res = await fetch(`${this.config.baseUrl}/api/chat`, {
      method: "POST",
      headers: authHeaders(this.config),
      signal,
      body: JSON.stringify({
        model: modelId,
        stream: true,
        messages: messages.map((m) => ({
          role: m.role,
          content: m.content,
          ...(m.images && m.images.length > 0 ? { images: m.images.map((u) => u.replace(/^data:image\/[^;]+;base64,/, "")) } : {}),
        })),
        options: {
          ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
          ...(params.topP !== undefined ? { top_p: params.topP } : {}),
          ...(params.maxTokens !== undefined ? { num_predict: params.maxTokens } : {}),
          ...(params.stop && params.stop.length > 0 ? { stop: params.stop } : {}),
        },
      }),
    });
    if (!res.ok) throw new Error(`Ollama chat failed: HTTP ${res.status} ${await res.text().catch(() => "")}`);
    return readSseStream(res, onToken, signal, (line) => {
      try {
        const j = JSON.parse(line) as { message?: { content?: string }; done?: boolean; prompt_eval_count?: number; eval_count?: number };
        return {
          token: j.message?.content,
          done: j.done === true,
          usage: j.done ? { promptTokens: j.prompt_eval_count, completionTokens: j.eval_count, totalTokens: (j.prompt_eval_count ?? 0) + (j.eval_count ?? 0) } : undefined,
        };
      } catch { return {}; }
    });
  }

  async pullModel(modelId: string, onProgress?: (status: string, percent?: number) => void): Promise<void> {
    const res = await fetch(`${this.config.baseUrl}/api/pull`, {
      method: "POST",
      headers: authHeaders(this.config),
      body: JSON.stringify({ model: modelId, stream: true }),
    });
    if (!res.ok || !res.body) throw new Error(`Ollama pull failed: HTTP ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const j = JSON.parse(line) as { status?: string; completed?: number; total?: number };
          const pct = j.total && j.completed !== undefined ? Math.round((j.completed / j.total) * 100) : undefined;
          onProgress?.(j.status ?? "", pct);
        } catch { /* ignore partial */ }
      }
    }
  }

  async deleteModel(modelId: string): Promise<void> {
    const res = await fetch(`${this.config.baseUrl}/api/delete`, {
      method: "DELETE",
      headers: authHeaders(this.config),
      body: JSON.stringify({ model: modelId }),
    });
    if (!res.ok) throw new Error(`Ollama delete failed: HTTP ${res.status}`);
  }
}

export class OpenAiCompatibleAdapter implements EngineAdapter {
  config: EngineConfig;
  constructor(config: EngineConfig) { this.config = config; }

  async health(): Promise<EngineHealth> {
    try {
      const res = await fetch(`${this.config.baseUrl}/v1/models`, { headers: authHeaders(this.config), signal: AbortSignal.timeout(4000) });
      return { engineId: this.config.id, online: res.ok, error: res.ok ? undefined : `HTTP ${res.status}`, checkedAt: Date.now() };
    } catch (e) {
      return { engineId: this.config.id, online: false, error: e instanceof Error ? e.message : String(e), checkedAt: Date.now() };
    }
  }

  async listModels(): Promise<ModelInfo[]> {
    const res = await fetch(`${this.config.baseUrl}/v1/models`, { headers: authHeaders(this.config), signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`List models failed: HTTP ${res.status}`);
    const data = (await res.json()) as { data?: { id: string }[] };
    return (data.data ?? []).map((m) => ({
      id: m.id, engineId: this.config.id, name: m.id, source: "server" as const,
      supportsStreaming: true,
      supportsVision: /vision|vl|llava|gpt-4o|claude|gemini/i.test(m.id),
      supportsTools: true,
    }));
  }

  async chatStream(modelId: string, messages: ChatMessage[], params: ChatParams, onToken: (t: string) => void, signal: AbortSignal) {
    const res = await fetch(`${this.config.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: authHeaders(this.config),
      signal,
      body: JSON.stringify({
        model: modelId,
        stream: true,
        messages: toOpenAiMessages(messages),
        ...(params.temperature !== undefined ? { temperature: params.temperature } : {}),
        ...(params.topP !== undefined ? { top_p: params.topP } : {}),
        ...(params.maxTokens !== undefined ? { max_tokens: params.maxTokens } : {}),
        ...(params.stop && params.stop.length > 0 ? { stop: params.stop } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Chat failed: HTTP ${res.status} ${await res.text().catch(() => "")}`);
    return readSseStream(res, onToken, signal, (line) => {
      if (line === "data: [DONE]") return { done: true };
      const payload = line.startsWith("data:") ? line.slice(5).trim() : line;
      try {
        const j = JSON.parse(payload) as { choices?: { delta?: { content?: string }; finish_reason?: string | null }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } };
        return {
          token: j.choices?.[0]?.delta?.content,
          done: j.choices?.[0]?.finish_reason != null,
          usage: j.usage ? { promptTokens: j.usage.prompt_tokens, completionTokens: j.usage.completion_tokens, totalTokens: j.usage.total_tokens } : undefined,
        };
      } catch { return {}; }
    });
  }

  async embeddings(modelId: string, texts: string[]): Promise<number[][]> {
    const res = await fetch(`${this.config.baseUrl}/v1/embeddings`, {
      method: "POST",
      headers: authHeaders(this.config),
      body: JSON.stringify({ model: modelId, input: texts }),
    });
    if (!res.ok) throw new Error(`Embeddings failed: HTTP ${res.status}`);
    const data = (await res.json()) as { data?: { embedding: number[]; index: number }[] };
    return (data.data ?? []).sort((a, b) => a.index - b.index).map((d) => d.embedding);
  }
}

export class LlamaCppAdapter implements EngineAdapter {
  config: EngineConfig;
  constructor(config: EngineConfig) { this.config = config; }

  async health(): Promise<EngineHealth> {
    try {
      const res = await fetch(`${this.config.baseUrl}/health`, { signal: AbortSignal.timeout(4000) });
      return { engineId: this.config.id, online: res.ok, error: res.ok ? undefined : `HTTP ${res.status}`, checkedAt: Date.now() };
    } catch (e) {
      return { engineId: this.config.id, online: false, error: e instanceof Error ? e.message : String(e), checkedAt: Date.now() };
    }
  }

  async listModels(): Promise<ModelInfo[]> {
    try {
      const res = await fetch(`${this.config.baseUrl}/v1/models`, { headers: authHeaders(this.config), signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const data = (await res.json()) as { data?: { id: string }[] };
        return (data.data ?? []).map((m) => ({ id: m.id, engineId: this.config.id, name: m.id, source: "server" as const, supportsStreaming: true }));
      }
    } catch { /* fall through to local scan */ }
    const files = await invoke<{ name: string; path: string; sizeBytes: number }[]>("scan_gguf_models");
    return files.map((f) => ({
      id: f.path, engineId: this.config.id, name: f.name, sizeBytes: f.sizeBytes,
      source: "local-file" as const, supportsStreaming: true,
    }));
  }

  async chatStream(modelId: string, messages: ChatMessage[], params: ChatParams, onToken: (t: string) => void, signal: AbortSignal) {
    const isPath = modelId.includes("/") || modelId.endsWith(".gguf");
    if (isPath) {
      await invoke("start_llama_server", { modelPath: modelId, port: new URL(this.config.baseUrl).port || "8080" });
    }
    const compat = new OpenAiCompatibleAdapter(this.config);
    return compat.chatStream(modelId, messages, params, onToken, signal);
  }
}

export class MlxAdapter implements EngineAdapter {
  config: EngineConfig;
  constructor(config: EngineConfig) { this.config = config; }

  async health(): Promise<EngineHealth> {
    try {
      const res = await fetch(`${this.config.baseUrl}/v1/models`, { signal: AbortSignal.timeout(4000) });
      return { engineId: this.config.id, online: res.ok, error: res.ok ? undefined : `HTTP ${res.status}`, checkedAt: Date.now() };
    } catch (e) {
      return { engineId: this.config.id, online: false, error: e instanceof Error ? e.message : String(e), checkedAt: Date.now() };
    }
  }

  async listModels(): Promise<ModelInfo[]> {
    const res = await fetch(`${this.config.baseUrl}/v1/models`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`MLX list models failed: HTTP ${res.status}`);
    const data = (await res.json()) as { data?: { id: string }[] };
    return (data.data ?? []).map((m) => ({
      id: m.id, engineId: this.config.id, name: m.id, source: "server" as const,
      supportsStreaming: true, hfId: m.id,
    }));
  }

  async chatStream(modelId: string, messages: ChatMessage[], params: ChatParams, onToken: (t: string) => void, signal: AbortSignal) {
    const compat = new OpenAiCompatibleAdapter(this.config);
    return compat.chatStream(modelId, messages, params, onToken, signal);
  }
}

export class TransformersJsAdapter implements EngineAdapter {
  config: EngineConfig;
  constructor(config: EngineConfig) { this.config = config; }

  async health(): Promise<EngineHealth> {
    return { engineId: this.config.id, online: typeof window !== "undefined", checkedAt: Date.now() };
  }

  async listModels(): Promise<ModelInfo[]> {
    return [
      { id: "Xenova/all-MiniLM-L6-v2", engineId: this.config.id, name: "all-MiniLM-L6-v2 (embeddings)", source: "huggingface", hfId: "Xenova/all-MiniLM-L6-v2", supportsStreaming: false },
      { id: "Xenova/Qwen2.5-0.5B-Instruct", engineId: this.config.id, name: "Qwen2.5-0.5B-Instruct (in-browser)", source: "huggingface", hfId: "Xenova/Qwen2.5-0.5B-Instruct", supportsStreaming: true },
    ];
  }

  async chatStream(modelId: string, messages: ChatMessage[], params: ChatParams, onToken: (t: string) => void, signal: AbortSignal) {
    const mod = await import("@huggingface/transformers");
    const generator = await mod.pipeline("text-generation", modelId, {
      dtype: "q4",
      device: "webgpu" in navigator ? "webgpu" : undefined,
    } as never);
    const prompt = messages.map((m) => `${m.role}: ${m.content}`).join("\n");
    const out = (await generator(prompt, {
      max_new_tokens: params.maxTokens ?? 512,
      temperature: params.temperature ?? 0.7,
      do_sample: true,
    })) as { generated_text?: string }[];
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    const text = out?.[0]?.generated_text ?? "";
    const reply = text.slice(prompt.length).trim();
    onToken(reply);
    return { content: reply };
  }

  async embeddings(_modelId: string, texts: string[]): Promise<number[][]> {
    const mod = await import("@huggingface/transformers");
    const extractor = await mod.pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
    const out = await extractor(texts, { pooling: "mean", normalize: true });
    const arr = (out as { tolist(): number[][] }).tolist();
    return arr;
  }
}

export function createAdapter(config: EngineConfig): EngineAdapter {
  switch (config.kind) {
    case "ollama": return new OllamaAdapter(config);
    case "llama-cpp": return new LlamaCppAdapter(config);
    case "mlx": return new MlxAdapter(config);
    case "transformers-js": return new TransformersJsAdapter(config);
    case "vllm":
    case "openai-compatible":
    default: return new OpenAiCompatibleAdapter(config);
  }
}

export const DEFAULT_ENGINES: EngineConfig[] = [
  { id: "ollama-default", kind: "ollama", name: "Ollama (local)", baseUrl: "http://localhost:11434", enabled: true },
  { id: "lmstudio-default", kind: "openai-compatible", name: "LM Studio", baseUrl: "http://localhost:1234", enabled: true },
  { id: "llamacpp-default", kind: "llama-cpp", name: "llama.cpp server", baseUrl: "http://localhost:8080", enabled: true },
  { id: "mlx-default", kind: "mlx", name: "MLX-LM (Apple Silicon)", baseUrl: "http://localhost:8080", enabled: true },
  { id: "vllm-default", kind: "vllm", name: "vLLM", baseUrl: "http://localhost:8000", enabled: false },
  { id: "tfjs-default", kind: "transformers-js", name: "Transformers.js (in-browser)", baseUrl: "", enabled: true },
];
