import { useState } from "react";
import { Plus, Puzzle, Trash2 } from "lucide-react";
import { useAppStore } from "../store/appStore";
import { uid } from "../lib/types";
import type { McpServerConfig } from "../lib/types";
import { BUILTIN_TOOLS } from "../lib/tools";

export function McpView() {
  const { mcpServers, upsertMcpServer, removeMcpServer } = useAppStore();
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"stdio" | "sse">("stdio");
  const [command, setCommand] = useState("");
  const [argsText, setArgsText] = useState("");
  const [url, setUrl] = useState("");

  async function add() {
    if (!name.trim()) return;
    const server: McpServerConfig = {
      id: uid("mcp"), name: name.trim(), transport,
      command: transport === "stdio" ? command.trim() || undefined : undefined,
      args: argsText.split(/\s+/).filter(Boolean),
      url: transport === "sse" ? url.trim() || undefined : undefined,
      env: {}, enabled: true,
    };
    await upsertMcpServer(server);
    setName(""); setCommand(""); setArgsText(""); setUrl("");
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold"><Puzzle size={20} /> Tools & MCP</h1>
          <p className="text-sm text-neutral-500">
            Built-in tools run locally. File tools always ask for approval first. MCP servers extend the model with external tools.
          </p>
        </div>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
          <h2 className="pb-2 font-medium">Built-in tools</h2>
          <ul className="space-y-2">
            {BUILTIN_TOOLS.map((t) => (
              <li key={t.name} className="rounded-lg bg-black/[0.03] dark:bg-white/[0.03] px-3 py-2">
                <p className="text-sm font-medium">{t.name} {t.requiresApproval && <span className="text-xs font-normal text-amber-600">· approval required</span>}</p>
                <p className="text-xs text-neutral-500">{t.description}</p>
              </li>
            ))}
          </ul>
          <p className="pt-2 text-xs text-neutral-500">
            Models emit tool calls as <code>```tool_call</code> blocks; Huffy Local Suite executes them locally and shows results inline.
          </p>
        </section>

        <section className="rounded-2xl border border-black/10 dark:border-white/10 p-4">
          <h2 className="pb-3 font-medium">MCP servers</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
            <select value={transport} onChange={(e) => setTransport(e.target.value as "stdio" | "sse")} className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none">
              <option value="stdio">stdio (local process)</option>
              <option value="sse">SSE (remote URL)</option>
            </select>
            {transport === "stdio" ? (
              <>
                <input value={command} onChange={(e) => setCommand(e.target.value)} placeholder="Command (e.g. npx)" className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
                <input value={argsText} onChange={(e) => setArgsText(e.target.value)} placeholder="Args (space separated)" className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none" />
              </>
            ) : (
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/sse" className="rounded-lg border border-black/10 dark:border-white/10 bg-white dark:bg-neutral-800 px-3 py-2 text-sm outline-none sm:col-span-2" />
            )}
          </div>
          <button onClick={() => void add()} disabled={!name.trim()} className="mt-3 flex items-center gap-1.5 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-black">
            <Plus size={14} /> Add MCP server
          </button>
          <ul className="mt-4 space-y-2">
            {mcpServers.length === 0 && <li className="text-sm text-neutral-500">No MCP servers configured.</li>}
            {mcpServers.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl border border-black/10 dark:border-white/10 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{s.name} <span className="text-xs font-normal text-neutral-500">({s.transport})</span></p>
                  <p className="truncate text-xs text-neutral-500">{s.transport === "stdio" ? `${s.command ?? ""} ${s.args.join(" ")}` : s.url}</p>
                </div>
                <label className="flex items-center gap-1 text-xs">
                  <input type="checkbox" checked={s.enabled} onChange={(e) => void upsertMcpServer({ ...s, enabled: e.target.checked })} /> Enabled
                </label>
                <button onClick={() => void removeMcpServer(s.id)} className="rounded-lg p-1.5 text-neutral-500 hover:bg-red-500/10 hover:text-red-600" aria-label={`Remove ${s.name}`}>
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
