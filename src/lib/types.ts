export type Role = "system" | "user" | "assistant" | "tool";

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: Role;
  content: string;
  images?: string[];
  toolCalls?: ToolCallRecord[];
  createdAt: number;
  tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  model?: string;
  engineId?: string;
  error?: string;
}

export interface ToolCallRecord {
  id: string;
  name: string;
  arguments: string;
  result?: string;
  status: "pending" | "running" | "done" | "error" | "rejected";
}

export interface Conversation {
  id: string;
  title: string;
  engineId: string;
  modelId: string;
  personaId?: string;
  systemPrompt?: string;
  temperature?: number;
  topP?: number;
  createdAt: number;
  updatedAt: number;
  tags: string[];
  folder?: string;
}

export interface Persona {
  id: string;
  name: string;
  systemPrompt: string;
  icon?: string;
  createdAt: number;
}

export type EngineKind =
  | "ollama"
  | "openai-compatible"
  | "llama-cpp"
  | "mlx"
  | "transformers-js"
  | "vllm";

export interface EngineConfig {
  id: string;
  kind: EngineKind;
  name: string;
  baseUrl: string;
  apiKey?: string;
  enabled: boolean;
}

export interface ModelInfo {
  id: string;
  engineId: string;
  name: string;
  sizeBytes?: number;
  quantization?: string;
  parameterSize?: string;
  contextLength?: number;
  supportsVision?: boolean;
  supportsTools?: boolean;
  supportsStreaming?: boolean;
  modifiedAt?: string;
  digest?: string;
  source?: "ollama" | "huggingface" | "local-file" | "server";
  hfId?: string;
  license?: string;
}

export interface EngineHealth {
  engineId: string;
  online: boolean;
  version?: string;
  error?: string;
  checkedAt: number;
}

export interface ChatParams {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  stop?: string[];
}

export interface StreamEvent {
  type: "token" | "done" | "error" | "tool_call" | "usage";
  content?: string;
  message?: ChatMessage;
  error?: string;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  toolCall?: ToolCallRecord;
}

export interface DocumentRecord {
  id: string;
  name: string;
  path?: string;
  mimeType: string;
  sizeBytes: number;
  chunkCount: number;
  createdAt: number;
}

export interface RagChunk {
  id: string;
  documentId: string;
  text: string;
  score: number;
  chunkIndex: number;
}

export interface McpServerConfig {
  id: string;
  name: string;
  transport: "stdio" | "sse";
  command?: string;
  args: string[];
  url?: string;
  env: Record<string, string>;
  enabled: boolean;
}

export interface AppSettings {
  theme: "light" | "dark" | "system";
  defaultEngineId: string;
  defaultModelId: string;
  ollamaBaseUrl: string;
  hfTokenSet: boolean;
  offlineMode: boolean;
  autoTitle: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: "system",
  defaultEngineId: "ollama-default",
  defaultModelId: "",
  ollamaBaseUrl: "http://localhost:11434",
  hfTokenSet: false,
  offlineMode: true,
  autoTitle: true,
};

export function uid(prefix = "id"): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatBytes(bytes?: number): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return "unknown size";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, i);
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
