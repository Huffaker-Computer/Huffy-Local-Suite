import { invoke } from "@tauri-apps/api/core";
import type { ToolCallRecord } from "./types";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute: (args: Record<string, unknown>) => Promise<string>;
  requiresApproval: boolean;
}

function argString(args: Record<string, unknown>, key: string): string {
  const v = args[key];
  return typeof v === "string" ? v : "";
}

export const BUILTIN_TOOLS: ToolDefinition[] = [
  {
    name: "read_file",
    description: "Read a text file from disk (user-approved paths only).",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
    requiresApproval: true,
    execute: async (args) => invoke<string>("read_text_file", { path: argString(args, "path") }),
  },
  {
    name: "list_directory",
    description: "List files in a directory (user-approved paths only).",
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
    requiresApproval: true,
    execute: async (args) => invoke<string>("list_directory", { path: argString(args, "path") }),
  },
  {
    name: "calculator",
    description: "Evaluate a simple arithmetic expression.",
    parameters: { type: "object", properties: { expression: { type: "string" } }, required: ["expression"] },
    requiresApproval: false,
    execute: async (args) => {
      const expr = argString(args, "expression");
      if (!/^[\d\s+\-*/().%]+$/.test(expr)) throw new Error("Expression contains unsupported characters");
      const result = Function(`"use strict"; return (${expr})`)() as unknown;
      return String(result);
    },
  },
  {
    name: "current_time",
    description: "Get the current date and time.",
    parameters: { type: "object", properties: {} },
    requiresApproval: false,
    execute: async () => new Date().toISOString(),
  },
];

export function toolDefinitionsForModel(): { type: "function"; function: { name: string; description: string; parameters: Record<string, unknown> } }[] {
  return BUILTIN_TOOLS.map((t) => ({
    type: "function" as const,
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

export async function executeToolCall(
  call: ToolCallRecord,
  approve: (call: ToolCallRecord) => Promise<boolean>,
): Promise<ToolCallRecord> {
  const tool = BUILTIN_TOOLS.find((t) => t.name === call.name);
  if (!tool) return { ...call, status: "error", result: `Unknown tool: ${call.name}` };
  if (tool.requiresApproval) {
    const ok = await approve({ ...call, status: "pending" });
    if (!ok) return { ...call, status: "rejected", result: "Rejected by user" };
  }
  try {
    const args = JSON.parse(call.arguments || "{}") as Record<string, unknown>;
    const result = await tool.execute(args);
    return { ...call, status: "done", result };
  } catch (e) {
    return { ...call, status: "error", result: e instanceof Error ? e.message : String(e) };
  }
}

export function parseToolCalls(text: string): ToolCallRecord[] {
  const calls: ToolCallRecord[] = [];
  const re = /```tool_call\s*([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    try {
      const j = JSON.parse(m[1].trim()) as { name?: string; arguments?: Record<string, unknown> | string; id?: string };
      if (j.name) {
        calls.push({
          id: j.id ?? `call_${calls.length}`,
          name: j.name,
          arguments: typeof j.arguments === "string" ? j.arguments : JSON.stringify(j.arguments ?? {}),
          status: "pending",
        });
      }
    } catch { /* ignore malformed */ }
  }
  return calls;
}
