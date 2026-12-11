import type { ChatMessage, Conversation } from "./types";
import { uid } from "./types";
import { createAdapter } from "./engines";
import { useAppStore } from "../store/appStore";
import { listChunks } from "./db";
import { buildRagContext, retrieveChunks } from "./rag";
import { executeToolCall, parseToolCalls } from "./tools";

export interface SendOptions {
  engineId?: string;
  modelId?: string;
  images?: string[];
  useRag?: boolean;
  onToolApproval?: (call: import("./types").ToolCallRecord) => Promise<boolean>;
}

export async function sendMessage(
  conversation: Conversation,
  userText: string,
  opts: SendOptions = {},
  signal?: AbortSignal,
): Promise<ChatMessage> {
  const store = useAppStore.getState();
  const engineId = opts.engineId ?? conversation.engineId;
  const modelId = opts.modelId ?? conversation.modelId;
  const engine = store.engines.find((e) => e.id === engineId);
  if (!engine) throw new Error(`Engine not found: ${engineId}`);
  if (!modelId) throw new Error("No model selected. Pull a model in the Models view first.");

  const userMsg: ChatMessage = {
    id: uid("msg"), conversationId: conversation.id, role: "user",
    content: userText, images: opts.images, createdAt: Date.now(),
  };
  await store.addMessage(userMsg);

  let history = [...store.messages, userMsg];
  if (opts.useRag) {
    try {
      const chunks = await listChunks();
      const hits = retrieveChunks(userText, chunks, 5);
      const ctx = buildRagContext(hits);
      if (ctx) {
        history = [
          { id: uid("msg"), conversationId: conversation.id, role: "system", content: ctx, createdAt: Date.now() },
          ...history,
        ];
      }
    } catch { /* RAG optional */ }
  }

  const systemContent = conversation.systemPrompt;
  const messages: ChatMessage[] = [];
  if (systemContent) {
    messages.push({ id: uid("msg"), conversationId: conversation.id, role: "system", content: systemContent, createdAt: Date.now() });
  }
  messages.push(...history.filter((m) => m.role !== "system" || m.id === history[0]?.id));

  const assistantMsg: ChatMessage = {
    id: uid("msg"), conversationId: conversation.id, role: "assistant",
    content: "", createdAt: Date.now(), model: modelId, engineId,
  };
  await store.addMessage(assistantMsg);
  store.setStreaming(true);

  const adapter = createAdapter(engine);
  try {
    const result = await adapter.chatStream(
      modelId,
      messages,
      { temperature: conversation.temperature, topP: conversation.topP },
      (token) => {
        const current = useAppStore.getState().messages.find((m) => m.id === assistantMsg.id);
        if (current) {
          useAppStore.setState({
            messages: useAppStore.getState().messages.map((m) =>
              m.id === assistantMsg.id ? { ...m, content: m.content + token } : m),
          });
        }
      },
      signal ?? new AbortController().signal,
    );
    let finalContent = result.content;
    let toolCalls = parseToolCalls(finalContent);
    if (toolCalls.length > 0 && opts.onToolApproval) {
      const executed = [];
      for (const call of toolCalls) {
        executed.push(await executeToolCall(call, opts.onToolApproval));
      }
      toolCalls = executed;
      const toolSummary = executed.map((c) => `Tool ${c.name} (${c.status}): ${c.result ?? ""}`).join("\n");
      finalContent = `${finalContent}\n\n---\n${toolSummary}`;
    }
    await store.patchMessage(assistantMsg.id, {
      content: finalContent,
      tokenUsage: result.usage,
      toolCalls: toolCalls.length > 0 ? toolCalls : undefined,
    });
    if (store.settings.autoTitle && conversation.title === "New chat") {
      const title = userText.trim().slice(0, 48) || "New chat";
      await store.updateConversation({ ...conversation, title });
    } else {
      await store.updateConversation(conversation);
    }
    return { ...assistantMsg, content: finalContent, tokenUsage: result.usage };
  } catch (e) {
    const aborted = e instanceof DOMException && e.name === "AbortError";
    const message = aborted ? "Generation stopped." : e instanceof Error ? e.message : String(e);
    await store.patchMessage(assistantMsg.id, { error: message });
    if (!aborted) throw e;
    return { ...assistantMsg, error: message };
  } finally {
    useAppStore.getState().setStreaming(false);
  }
}

export function exportConversationMarkdown(conversation: Conversation, messages: ChatMessage[]): string {
  const lines = [`# ${conversation.title}`, "", `Model: ${conversation.modelId} · Engine: ${conversation.engineId}`, ""];
  for (const m of messages) {
    lines.push(`## ${m.role === "user" ? "You" : m.role === "assistant" ? "Assistant" : m.role}`, "", m.content, "");
  }
  return lines.join("\n");
}

export function exportConversationJson(conversation: Conversation, messages: ChatMessage[]): string {
  return JSON.stringify({ conversation, messages }, null, 2);
}
