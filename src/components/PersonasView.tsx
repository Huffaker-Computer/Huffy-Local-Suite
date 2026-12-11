import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useAppStore } from "../store/appStore";
import { uid } from "../lib/types";
import type { Persona } from "../lib/types";

const PRESETS: Omit<Persona, "id" | "createdAt">[] = [
  { name: "Helpful Assistant", systemPrompt: "You are a helpful, concise assistant." },
  { name: "Code Reviewer", systemPrompt: "You are a senior software engineer. Review code for bugs, security issues, and clarity. Suggest concrete fixes with examples." },
  { name: "Writer", systemPrompt: "You are a skilled writer. Help draft, edit, and improve text while preserving the author's voice." },
  { name: "Tutor", systemPrompt: "You are a patient tutor. Explain concepts step by step, check understanding, and adapt to the learner's level." },
];

export function PersonasView() {
  const { personas, upsertPersona, removePersona, newConversation } = useAppStore();
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [icon, setIcon] = useState("🤖");

  async function create() {
    if (!name.trim() || !prompt.trim()) return;
    await upsertPersona({ id: uid("persona"), name: name.trim(), systemPrompt: prompt.trim(), icon: icon || undefined, createdAt: Date.now() });
    setName("");
    setPrompt("");
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="text-xl font-semibold">Personas & System Prompts</h1>
          <p className="text-sm text-neutral-500">Reusable instructions applied to new chats. Start a chat from any persona.</p>
        </div>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
          <h2 className="pb-3 font-medium">New persona</h2>
          <div className="flex flex-wrap gap-2">
            <input value={icon} onChange={(e) => setIcon(e.target.value)} className="w-16 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-2 py-2 text-center text-sm outline-none" aria-label="Icon" />
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="min-w-40 flex-1 rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
          </div>
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="System prompt…" rows={4} className="mt-2 w-full rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
          <button onClick={() => void create()} disabled={!name.trim() || !prompt.trim()} className="mt-2 flex items-center gap-1.5 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-black">
            <Plus size={14} /> Create persona
          </button>
        </section>

        <section>
          <h2 className="pb-2 font-medium">Presets</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {PRESETS.map((p) => (
              <div key={p.name} className="rounded-xl border border-black/10 dark:border-white/10 p-3">
                <p className="text-sm font-medium">{p.name}</p>
                <p className="line-clamp-2 pt-1 text-xs text-neutral-500">{p.systemPrompt}</p>
                <div className="flex gap-2 pt-2">
                  <button onClick={() => void upsertPersona({ ...p, id: uid("persona"), createdAt: Date.now() })} className="rounded-lg border border-black/10 dark:border-white/10 px-2.5 py-1 text-xs hover:bg-black/5 dark:hover:bg-white/5">Save</button>
                  <button onClick={() => void newConversation({ title: p.name, systemPrompt: p.systemPrompt })} className="rounded-lg bg-neutral-900 px-2.5 py-1 text-xs text-white dark:bg-white dark:text-black">Start chat</button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section>
          <h2 className="pb-2 font-medium">Your personas</h2>
          {personas.length === 0 && <p className="text-sm text-neutral-500">None yet.</p>}
          <ul className="space-y-2">
            {personas.map((p) => (
              <li key={p.id} className="flex items-start gap-3 rounded-xl border border-black/10 dark:border-white/10 p-3">
                <span className="text-xl">{p.icon ?? "🤖"}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{p.name}</p>
                  <p className="line-clamp-3 text-xs text-neutral-500">{p.systemPrompt}</p>
                </div>
                <button onClick={() => void newConversation({ title: p.name, personaId: p.id, systemPrompt: p.systemPrompt })} className="shrink-0 rounded-lg bg-neutral-900 px-2.5 py-1 text-xs text-white dark:bg-white dark:text-black">Chat</button>
                <button onClick={() => void removePersona(p.id)} className="shrink-0 rounded-lg p-1.5 text-neutral-500 hover:bg-red-500/10 hover:text-red-600" aria-label={`Delete ${p.name}`}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
