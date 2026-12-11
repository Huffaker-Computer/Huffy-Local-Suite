import { useEffect, useRef, useState } from "react";
import {
  ArrowUp, BookOpen, Copy, Download, ImagePlus, Mic, MicOff, Pencil, RefreshCw, Square, Trash2, Volume2, X,
} from "lucide-react";
import { useAppStore } from "../store/appStore";
import type { ChatMessage, ToolCallRecord } from "../lib/types";
import { exportConversationJson, exportConversationMarkdown, sendMessage } from "../lib/chat";
import { Markdown } from "./Markdown";
import { VoiceInput, speakText, speechRecognitionSupported, stopSpeaking } from "../lib/voice";

function ToolCallBadge({ call }: { call: ToolCallRecord }) {
  return (
    <div className="mt-2 rounded-lg border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 px-3 py-2 text-xs">
      <span className="font-medium">{call.name}</span>{" "}
      <span className="text-neutral-500">({call.status})</span>
      {call.result && <pre className="mt-1 whitespace-pre-wrap break-words">{call.result}</pre>}
    </div>
  );
}

function MessageBubble({
  message, onRegenerate, onEdit, onDelete,
}: {
  message: ChatMessage;
  onRegenerate?: () => void;
  onEdit?: (text: string) => void;
  onDelete?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const isUser = message.role === "user";

  if (editing) {
    return (
      <div className="flex justify-end">
        <div className="w-full max-w-2xl rounded-2xl bg-neutral-200 dark:bg-neutral-800 p-3">
          <textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-900 p-2 text-sm outline-none"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button onClick={() => setEditing(false)} className="rounded-lg px-3 py-1.5 text-sm hover:bg-black/5 dark:hover:bg-white/5">Cancel</button>
            <button
              onClick={() => { onEdit?.(draft); setEditing(false); }}
              className="rounded-lg bg-neutral-900 px-3 py-1.5 text-sm text-white dark:bg-white dark:text-black"
            >
              Save & resend
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`group flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] ${isUser ? "rounded-2xl bg-neutral-200 dark:bg-neutral-800 px-4 py-3" : "px-1 py-1"}`}>
        {message.images && message.images.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {message.images.map((src, i) => (
              <img key={i} src={src} alt="attachment" className="max-h-48 rounded-lg object-contain" />
            ))}
          </div>
        )}
        {isUser ? (
          <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
        ) : (
          <div className="text-sm leading-relaxed">
            <Markdown content={message.content || "…"} />
          </div>
        )}
        {message.toolCalls?.map((c) => <ToolCallBadge key={c.id} call={c} />)}
        {message.error && (
          <p className="mt-2 rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">{message.error}</p>
        )}
        <div className="mt-1 flex items-center gap-1 text-xs text-neutral-500">
          {message.model && <span>{message.model}</span>}
          {message.tokenUsage?.totalTokens !== undefined && <span>· {message.tokenUsage.totalTokens} tokens</span>}
          <span className="ml-auto flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
            {!isUser && message.content && (
              <>
                <button aria-label="Copy" onClick={() => void navigator.clipboard.writeText(message.content)} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"><Copy size={14} /></button>
                <button aria-label="Read aloud" onClick={() => speakText(message.content)} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"><Volume2 size={14} /></button>
                <button aria-label="Regenerate" onClick={onRegenerate} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"><RefreshCw size={14} /></button>
              </>
            )}
            {isUser && (
              <>
                <button aria-label="Edit" onClick={() => { setDraft(message.content); setEditing(true); }} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"><Pencil size={14} /></button>
                <button aria-label="Delete" onClick={onDelete} className="rounded p-1 hover:bg-black/10 dark:hover:bg-white/10"><Trash2 size={14} /></button>
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ChatView() {
  const store = useAppStore();
  const {
    conversations, activeConversationId, messages, engines, models, health,
    streaming, setStreaming, compareMode, compareModelIds, documents,
  } = store;
  const conversation = conversations.find((c) => c.id === activeConversationId) ?? null;
  const [input, setInput] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [useRag, setUseRag] = useState(false);
  const [listening, setListening] = useState(false);
  const [pendingTool, setPendingTool] = useState<ToolCallRecord | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const voiceRef = useRef<VoiceInput | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);

  useEffect(() => () => { voiceRef.current?.stop(); stopSpeaking(); }, []);

  const activeEngine = conversation ? engines.find((e) => e.id === conversation.engineId) : undefined;
  const engineModels = conversation ? models.filter((m) => m.engineId === conversation.engineId) : [];
  const engineOnline = conversation ? health[conversation.engineId]?.online : false;

  async function approveTool(call: ToolCallRecord): Promise<boolean> {
    setPendingTool(call);
    return new Promise((resolve) => {
      const check = () => {
        if (!useAppStore.getState().streaming) return;
        requestAnimationFrame(check);
      };
      void check;
      const timer = setInterval(() => {
        const el = document.getElementById("tool-approve-yes");
        if (el) {
          clearInterval(timer);
          el.onclick = () => { setPendingTool(null); resolve(true); };
          const no = document.getElementById("tool-approve-no");
          if (no) no.onclick = () => { setPendingTool(null); resolve(false); };
        }
      }, 100);
      setTimeout(() => { clearInterval(timer); setPendingTool(null); resolve(false); }, 120000);
    });
  }

  async function handleSend(textOverride?: string, modelOverride?: { engineId: string; modelId: string }) {
    if (!conversation) return;
    const text = (textOverride ?? input).trim();
    if (!text && images.length === 0) return;
    if (!textOverride) setInput("");
    const imgs = images.length > 0 ? [...images] : undefined;
    setImages([]);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await sendMessage(
        conversation,
        text || "(image)",
        { images: imgs, useRag, engineId: modelOverride?.engineId, modelId: modelOverride?.modelId, onToolApproval: approveTool },
        controller.signal,
      );
    } catch {
      /* error already recorded on assistant message */
    } finally {
      abortRef.current = null;
    }
  }

  async function handleRegenerate() {
    if (!conversation) return;
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const idx = messages.indexOf(lastUser);
    for (const m of messages.slice(idx + 1)) await store.removeMessage(m.id);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await sendMessage(conversation, lastUser.content, { images: lastUser.images, useRag }, controller.signal);
    } catch { /* recorded */ }
  }

  async function handleEditResend(message: ChatMessage, newText: string) {
    if (!conversation) return;
    await store.patchMessage(message.id, { content: newText });
    const idx = messages.findIndex((m) => m.id === message.id);
    for (const m of messages.slice(idx + 1)) await store.removeMessage(m.id);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await sendMessage(conversation, newText, { images: message.images, useRag }, controller.signal);
    } catch { /* recorded */ }
  }

  function onPickImages(files: FileList | null) {
    if (!files) return;
    for (const file of Array.from(files)) {
      const reader = new FileReader();
      reader.onload = () => setImages((prev) => [...prev, String(reader.result)]);
      reader.readAsDataURL(file);
    }
  }

  function toggleVoice() {
    if (listening) {
      voiceRef.current?.stop();
      setListening(false);
      return;
    }
    const voice = new VoiceInput();
    voiceRef.current = voice;
    const ok = voice.start((text, isFinal) => {
      setInput((prev) => (isFinal ? prev + text + " " : prev));
      if (isFinal) setListening(false);
    }, () => setListening(false));
    setListening(ok);
  }

  function downloadExport(kind: "md" | "json") {
    if (!conversation) return;
    const content = kind === "md" ? exportConversationMarkdown(conversation, messages) : exportConversationJson(conversation, messages);
    const blob = new Blob([content], { type: kind === "md" ? "text/markdown" : "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${conversation.title.replace(/[^\w-]+/g, "-")}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!conversation) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <h1 className="text-2xl font-semibold">Huffy Local Suite</h1>
        <p className="max-w-md text-sm text-neutral-500">
          Local-first AI chat powered by Ollama, llama.cpp, MLX, Hugging Face, and more. Create a new chat to get started.
        </p>
        <button onClick={() => void store.newConversation()} className="rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-black">
          New chat
        </button>
      </div>
    );
  }

  const visibleMessages = messages.filter((m) => m.role !== "system");

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b border-black/10 dark:border-white/10 px-4 py-2">
        <input
          value={conversation.title}
          onChange={(e) => void store.updateConversation({ ...conversation, title: e.target.value })}
          className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
          aria-label="Conversation title"
        />
        <select
          value={conversation.engineId}
          onChange={(e) => {
            const engineId = e.target.value;
            const first = models.find((m) => m.engineId === engineId);
            void store.updateConversation({ ...conversation, engineId, modelId: first?.id ?? "" });
          }}
          className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-2 py-1.5 text-sm"
          aria-label="Engine"
        >
          {engines.map((e) => (
            <option key={e.id} value={e.id}>{e.name}{health[e.id] ? (health[e.id].online ? " ●" : " ○") : ""}</option>
          ))}
        </select>
        <select
          value={conversation.modelId}
          onChange={(e) => void store.updateConversation({ ...conversation, modelId: e.target.value })}
          className="max-w-56 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-2 py-1.5 text-sm"
          aria-label="Model"
        >
          {engineModels.length === 0 && <option value="">No models — open Models view</option>}
          {engineModels.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
        <button
          onClick={() => store.setCompareMode(!compareMode)}
          className={`rounded-lg px-3 py-1.5 text-sm ${compareMode ? "bg-neutral-900 text-white dark:bg-white dark:text-black" : "border border-black/10 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/5"}`}
        >
          Compare
        </button>
        <button onClick={() => downloadExport("md")} className="rounded-lg border border-black/10 dark:border-white/10 p-1.5 hover:bg-black/5 dark:hover:bg-white/5" aria-label="Export Markdown">
          <Download size={16} />
        </button>
      </header>

      {compareMode && (
        <div className="border-b border-black/10 dark:border-white/10 px-4 py-2">
          <p className="pb-1 text-xs text-neutral-500">Compare models — pick up to 3 extra models, then send. Each gets its own reply pane below.</p>
          <div className="flex flex-wrap gap-2">
            {models.slice(0, 40).map((m) => {
              const selected = compareModelIds.includes(m.id);
              return (
                <button
                  key={`${m.engineId}:${m.id}`}
                  onClick={() => store.setCompareModelIds(selected ? compareModelIds.filter((x) => x !== m.id) : [...compareModelIds, m.id].slice(0, 3))}
                  className={`rounded-full px-2.5 py-1 text-xs ${selected ? "bg-neutral-900 text-white dark:bg-white dark:text-black" : "border border-black/10 dark:border-white/10"}`}
                >
                  {m.name}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {pendingTool && (
        <div className="mx-4 mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          <p className="font-medium">Tool approval requested: {pendingTool.name}</p>
          <pre className="mt-1 whitespace-pre-wrap text-xs">{pendingTool.arguments}</pre>
          <div className="mt-2 flex gap-2">
            <button id="tool-approve-yes" className="rounded-lg bg-neutral-900 px-3 py-1.5 text-white dark:bg-white dark:text-black">Approve</button>
            <button id="tool-approve-no" className="rounded-lg border border-black/10 dark:border-white/10 px-3 py-1.5">Reject</button>
          </div>
        </div>
      )}

      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-3xl space-y-4">
          {visibleMessages.length === 0 && (
            <div className="py-16 text-center">
              <h2 className="text-xl font-semibold">How can I help?</h2>
              <p className="mt-2 text-sm text-neutral-500">
                {engineOnline
                  ? `Chatting with ${conversation.modelId || "no model selected"} via ${activeEngine?.name ?? conversation.engineId}.`
                  : `${activeEngine?.name ?? "Engine"} appears offline. Start it (e.g. Ollama) or pick another engine, then refresh models in Settings.`}
              </p>
              <div className="mt-6 grid gap-2 text-left sm:grid-cols-2">
                {["Explain quantum computing simply", "Write a haiku about local AI", "Help me debug this code", "Summarize today's news-free briefing"].map((s) => (
                  <button key={s} onClick={() => void handleSend(s)} className="rounded-xl border border-black/10 dark:border-white/10 px-4 py-3 text-sm hover:bg-black/5 dark:hover:bg-white/5">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {visibleMessages.map((m, i) => (
            <MessageBubble
              key={m.id}
              message={m}
              onRegenerate={i === visibleMessages.length - 1 && m.role === "assistant" ? () => void handleRegenerate() : undefined}
              onEdit={(text) => void handleEditResend(m, text)}
              onDelete={() => void store.removeMessage(m.id)}
            />
          ))}
          {compareMode && compareModelIds.length > 0 && (
            <div className="grid gap-3 pt-2 md:grid-cols-2">
              {compareModelIds.map((modelId) => {
                const model = models.find((x) => x.id === modelId);
                return (
                  <div key={modelId} className="rounded-xl border border-black/10 dark:border-white/10 p-3">
                    <p className="pb-2 text-xs font-medium text-neutral-500">{model?.name ?? modelId}</p>
                    <button
                      onClick={() => void handleSend(input || "Hello", model ? { engineId: model.engineId, modelId: model.id } : undefined)}
                      className="rounded-lg bg-neutral-900 px-3 py-1.5 text-xs text-white dark:bg-white dark:text-black"
                    >
                      Ask this model
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="px-4 pb-4">
        <div className="mx-auto max-w-3xl">
          {images.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-2">
              {images.map((src, i) => (
                <span key={i} className="relative">
                  <img src={src} alt="to send" className="h-16 rounded-lg object-cover" />
                  <button onClick={() => setImages(images.filter((_, j) => j !== i))} className="absolute -right-1 -top-1 rounded-full bg-black text-white p-0.5" aria-label="Remove image">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div
            className="flex items-end gap-2 rounded-2xl border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-900 p-2 shadow-sm"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); onPickImages(e.dataTransfer.files); }}
          >
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onPickImages(e.target.files)} />
            <button onClick={() => fileRef.current?.click()} className="rounded-lg p-2 hover:bg-black/5 dark:hover:bg-white/5" aria-label="Attach image">
              <ImagePlus size={18} />
            </button>
            <button
              onClick={() => setUseRag((v) => !v)}
              className={`rounded-lg p-2 ${useRag ? "bg-neutral-900 text-white dark:bg-white dark:text-black" : "hover:bg-black/5 dark:hover:bg-white/5"}`}
              aria-label="Toggle document RAG"
              title={documents.length ? `${documents.length} document(s) indexed` : "No documents indexed yet"}
            >
              <BookOpen size={18} />
            </button>
            {speechRecognitionSupported() && (
              <button onClick={toggleVoice} className={`rounded-lg p-2 ${listening ? "bg-red-500 text-white" : "hover:bg-black/5 dark:hover:bg-white/5"}`} aria-label="Voice input">
                {listening ? <MicOff size={18} /> : <Mic size={18} />}
              </button>
            )}
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void handleSend(); }
              }}
              rows={1}
              placeholder={listening ? "Listening…" : "Message Huffy Local Suite…"}
              className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-1 py-2 text-sm outline-none"
            />
            {streaming ? (
              <button
                onClick={() => { abortRef.current?.abort(); setStreaming(false); }}
                className="rounded-full bg-neutral-900 p-2.5 text-white dark:bg-white dark:text-black"
                aria-label="Stop generating"
              >
                <Square size={16} />
              </button>
            ) : (
              <button
                onClick={() => void handleSend()}
                disabled={!input.trim() && images.length === 0}
                className="rounded-full bg-neutral-900 p-2.5 text-white disabled:opacity-30 dark:bg-white dark:text-black"
                aria-label="Send"
              >
                <ArrowUp size={16} />
              </button>
            )}
          </div>
          <p className="pt-2 text-center text-xs text-neutral-500">
            Local models can make mistakes. Verify important information. {useRag ? "RAG on." : ""} Enter to send · Shift+Enter for new line
          </p>
        </div>
      </div>
    </div>
  );
}
