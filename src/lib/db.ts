import Database from "@tauri-apps/plugin-sql";
import type { Conversation, Persona, ChatMessage, DocumentRecord, McpServerConfig, EngineConfig } from "./types";

let dbPromise: Promise<Database> | null = null;

export function getDb(): Promise<Database> {
  if (!dbPromise) {
    dbPromise = Database.load("sqlite:huffy-local-suite.db").then(async (db) => {
      await db.execute(`
        CREATE TABLE IF NOT EXISTS conversations (
          id TEXT PRIMARY KEY, title TEXT NOT NULL, engine_id TEXT NOT NULL,
          model_id TEXT NOT NULL, persona_id TEXT, system_prompt TEXT,
          temperature REAL, top_p REAL, created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL, tags TEXT NOT NULL DEFAULT '[]', folder TEXT
        );
        CREATE TABLE IF NOT EXISTS messages (
          id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, role TEXT NOT NULL,
          content TEXT NOT NULL, images TEXT, tool_calls TEXT, created_at INTEGER NOT NULL,
          prompt_tokens INTEGER, completion_tokens INTEGER, total_tokens INTEGER,
          model TEXT, engine_id TEXT, error TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id, created_at);
        CREATE TABLE IF NOT EXISTS personas (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, system_prompt TEXT NOT NULL,
          icon TEXT, created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS engines (
          id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL,
          base_url TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, path TEXT, mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL, chunk_count INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS chunks (
          id TEXT PRIMARY KEY, document_id TEXT NOT NULL, chunk_index INTEGER NOT NULL,
          text TEXT NOT NULL, embedding TEXT
        );
        CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(document_id, chunk_index);
        CREATE TABLE IF NOT EXISTS mcp_servers (
          id TEXT PRIMARY KEY, name TEXT NOT NULL, transport TEXT NOT NULL,
          command TEXT, args TEXT NOT NULL DEFAULT '[]', url TEXT,
          env TEXT NOT NULL DEFAULT '{}', enabled INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY, value TEXT NOT NULL
        );
      `);
      return db;
    });
  }
  return dbPromise;
}

interface ConvRow {
  id: string; title: string; engine_id: string; model_id: string; persona_id: string | null;
  system_prompt: string | null; temperature: number | null; top_p: number | null;
  created_at: number; updated_at: number; tags: string; folder: string | null;
}

function rowToConversation(r: ConvRow): Conversation {
  return {
    id: r.id, title: r.title, engineId: r.engine_id, modelId: r.model_id,
    personaId: r.persona_id ?? undefined, systemPrompt: r.system_prompt ?? undefined,
    temperature: r.temperature ?? undefined, topP: r.top_p ?? undefined,
    createdAt: r.created_at, updatedAt: r.updated_at,
    tags: JSON.parse(r.tags || "[]") as string[], folder: r.folder ?? undefined,
  };
}

export async function listConversations(): Promise<Conversation[]> {
  const db = await getDb();
  const rows = await db.select<ConvRow[]>(
    "SELECT * FROM conversations ORDER BY updated_at DESC",
  );
  return rows.map(rowToConversation);
}

export async function createConversation(c: Conversation): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO conversations (id,title,engine_id,model_id,persona_id,system_prompt,temperature,top_p,created_at,updated_at,tags,folder)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [c.id, c.title, c.engineId, c.modelId, c.personaId ?? null, c.systemPrompt ?? null,
     c.temperature ?? null, c.topP ?? null, c.createdAt, c.updatedAt, JSON.stringify(c.tags), c.folder ?? null],
  );
}

export async function updateConversation(c: Conversation): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE conversations SET title=$1, engine_id=$2, model_id=$3, persona_id=$4, system_prompt=$5,
     temperature=$6, top_p=$7, updated_at=$8, tags=$9, folder=$10 WHERE id=$11`,
    [c.title, c.engineId, c.modelId, c.personaId ?? null, c.systemPrompt ?? null,
     c.temperature ?? null, c.topP ?? null, c.updatedAt, JSON.stringify(c.tags), c.folder ?? null, c.id],
  );
}

export async function deleteConversation(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM messages WHERE conversation_id=$1", [id]);
  await db.execute("DELETE FROM conversations WHERE id=$1", [id]);
}

interface MsgRow {
  id: string; conversation_id: string; role: string; content: string; images: string | null;
  tool_calls: string | null; created_at: number; prompt_tokens: number | null;
  completion_tokens: number | null; total_tokens: number | null; model: string | null;
  engine_id: string | null; error: string | null;
}

export async function listMessages(conversationId: string): Promise<ChatMessage[]> {
  const db = await getDb();
  const rows = await db.select<MsgRow[]>(
    "SELECT * FROM messages WHERE conversation_id=$1 ORDER BY created_at ASC, rowid ASC",
    [conversationId],
  );
  return rows.map((r) => ({
    id: r.id, conversationId: r.conversation_id, role: r.role as ChatMessage["role"],
    content: r.content, images: r.images ? (JSON.parse(r.images) as string[]) : undefined,
    toolCalls: r.tool_calls ? JSON.parse(r.tool_calls) : undefined,
    createdAt: r.created_at,
    tokenUsage: (r.prompt_tokens != null || r.completion_tokens != null || r.total_tokens != null)
      ? { promptTokens: r.prompt_tokens ?? undefined, completionTokens: r.completion_tokens ?? undefined, totalTokens: r.total_tokens ?? undefined }
      : undefined,
    model: r.model ?? undefined, engineId: r.engine_id ?? undefined, error: r.error ?? undefined,
  }));
}

export async function insertMessage(m: ChatMessage): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO messages (id,conversation_id,role,content,images,tool_calls,created_at,prompt_tokens,completion_tokens,total_tokens,model,engine_id,error)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
    [m.id, m.conversationId, m.role, m.content, m.images ? JSON.stringify(m.images) : null,
     m.toolCalls ? JSON.stringify(m.toolCalls) : null, m.createdAt,
     m.tokenUsage?.promptTokens ?? null, m.tokenUsage?.completionTokens ?? null, m.tokenUsage?.totalTokens ?? null,
     m.model ?? null, m.engineId ?? null, m.error ?? null],
  );
}

export async function updateMessage(m: ChatMessage): Promise<void> {
  const db = await getDb();
  await db.execute(
    `UPDATE messages SET content=$1, images=$2, tool_calls=$3, prompt_tokens=$4, completion_tokens=$5,
     total_tokens=$6, model=$7, engine_id=$8, error=$9 WHERE id=$10`,
    [m.content, m.images ? JSON.stringify(m.images) : null, m.toolCalls ? JSON.stringify(m.toolCalls) : null,
     m.tokenUsage?.promptTokens ?? null, m.tokenUsage?.completionTokens ?? null, m.tokenUsage?.totalTokens ?? null,
     m.model ?? null, m.engineId ?? null, m.error ?? null, m.id],
  );
}

export async function deleteMessage(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM messages WHERE id=$1", [id]);
}

export async function searchMessages(query: string): Promise<ChatMessage[]> {
  const db = await getDb();
  const like = `%${query}%`;
  const rows = await db.select<MsgRow[]>(
    "SELECT * FROM messages WHERE content LIKE $1 ORDER BY created_at DESC LIMIT 50",
    [like],
  );
  return rows.map((r) => ({
    id: r.id, conversationId: r.conversation_id, role: r.role as ChatMessage["role"],
    content: r.content, createdAt: r.created_at,
  }));
}

export async function listPersonas(): Promise<Persona[]> {
  const db = await getDb();
  return db.select<Persona[]>("SELECT id,name,system_prompt AS systemPrompt,icon,created_at AS createdAt FROM personas ORDER BY created_at ASC");
}

export async function upsertPersona(p: Persona): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO personas (id,name,system_prompt,icon,created_at) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT(id) DO UPDATE SET name=$2, system_prompt=$3, icon=$4`,
    [p.id, p.name, p.systemPrompt, p.icon ?? null, p.createdAt],
  );
}

export async function deletePersona(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM personas WHERE id=$1", [id]);
}

export async function listEngines(): Promise<EngineConfig[]> {
  const db = await getDb();
  const rows = await db.select<{ id: string; kind: string; name: string; base_url: string; enabled: number }[]>(
    "SELECT * FROM engines ORDER BY name ASC",
  );
  return rows.map((r) => ({ id: r.id, kind: r.kind as EngineConfig["kind"], name: r.name, baseUrl: r.base_url, enabled: r.enabled === 1 }));
}

export async function upsertEngine(e: EngineConfig): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO engines (id,kind,name,base_url,enabled) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT(id) DO UPDATE SET kind=$2, name=$3, base_url=$4, enabled=$5`,
    [e.id, e.kind, e.name, e.baseUrl, e.enabled ? 1 : 0],
  );
}

export async function deleteEngine(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM engines WHERE id=$1", [id]);
}

export async function listDocuments(): Promise<DocumentRecord[]> {
  const db = await getDb();
  const rows = await db.select<{ id: string; name: string; path: string | null; mime_type: string; size_bytes: number; chunk_count: number; created_at: number }[]>(
    "SELECT * FROM documents ORDER BY created_at DESC",
  );
  return rows.map((r) => ({ id: r.id, name: r.name, path: r.path ?? undefined, mimeType: r.mime_type, sizeBytes: r.size_bytes, chunkCount: r.chunk_count, createdAt: r.created_at }));
}

export async function insertDocument(d: DocumentRecord, chunks: string[]): Promise<void> {
  const db = await getDb();
  await db.execute(
    "INSERT INTO documents (id,name,path,mime_type,size_bytes,chunk_count,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [d.id, d.name, d.path ?? null, d.mimeType, d.sizeBytes, chunks.length, d.createdAt],
  );
  for (let i = 0; i < chunks.length; i++) {
    await db.execute(
      "INSERT INTO chunks (id,document_id,chunk_index,text) VALUES ($1,$2,$3,$4)",
      [`${d.id}_${i}`, d.id, i, chunks[i]],
    );
  }
}

export async function deleteDocument(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM chunks WHERE document_id=$1", [id]);
  await db.execute("DELETE FROM documents WHERE id=$1", [id]);
}

export async function listChunks(): Promise<{ documentId: string; text: string; chunkIndex: number }[]> {
  const db = await getDb();
  return db.select("SELECT document_id AS documentId, text, chunk_index AS chunkIndex FROM chunks ORDER BY document_id, chunk_index");
}

export async function listMcpServers(): Promise<McpServerConfig[]> {
  const db = await getDb();
  const rows = await db.select<{ id: string; name: string; transport: string; command: string | null; args: string; url: string | null; env: string; enabled: number }[]>(
    "SELECT * FROM mcp_servers ORDER BY name ASC",
  );
  return rows.map((r) => ({
    id: r.id, name: r.name, transport: r.transport as McpServerConfig["transport"],
    command: r.command ?? undefined, args: JSON.parse(r.args || "[]"), url: r.url ?? undefined,
    env: JSON.parse(r.env || "{}"), enabled: r.enabled === 1,
  }));
}

export async function upsertMcpServer(s: McpServerConfig): Promise<void> {
  const db = await getDb();
  await db.execute(
    `INSERT INTO mcp_servers (id,name,transport,command,args,url,env,enabled) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
     ON CONFLICT(id) DO UPDATE SET name=$2, transport=$3, command=$4, args=$5, url=$6, env=$7, enabled=$8`,
    [s.id, s.name, s.transport, s.command ?? null, JSON.stringify(s.args), s.url ?? null, JSON.stringify(s.env), s.enabled ? 1 : 0],
  );
}

export async function deleteMcpServer(id: string): Promise<void> {
  const db = await getDb();
  await db.execute("DELETE FROM mcp_servers WHERE id=$1", [id]);
}

export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const rows = await db.select<{ value: string }[]>("SELECT value FROM settings WHERE key=$1", [key]);
  return rows[0]?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.execute(
    "INSERT INTO settings (key,value) VALUES ($1,$2) ON CONFLICT(key) DO UPDATE SET value=$2",
    [key, value],
  );
}
