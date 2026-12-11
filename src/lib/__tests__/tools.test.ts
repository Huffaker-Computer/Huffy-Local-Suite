import { describe, expect, it, vi } from "vitest";
import { executeToolCall, parseToolCalls } from "../tools";

describe("parseToolCalls", () => {
  it("parses a tool_call block", () => {
    const text = 'Let me check.\n```tool_call\n{"name":"calculator","arguments":{"expression":"2+2"}}\n```';
    const calls = parseToolCalls(text);
    expect(calls).toHaveLength(1);
    expect(calls[0].name).toBe("calculator");
  });

  it("ignores malformed blocks", () => {
    expect(parseToolCalls("```tool_call\nnot json\n```")).toEqual([]);
  });

  it("returns empty for plain text", () => {
    expect(parseToolCalls("hello")).toEqual([]);
  });
});

describe("executeToolCall", () => {
  it("runs the calculator without approval", async () => {
    const approve = vi.fn(async () => true);
    const result = await executeToolCall(
      { id: "1", name: "calculator", arguments: '{"expression":"2+3*4"}', status: "pending" },
      approve,
    );
    expect(result.status).toBe("done");
    expect(result.result).toBe("14");
    expect(approve).not.toHaveBeenCalled();
  });

  it("rejects unsafe expressions", async () => {
    const result = await executeToolCall(
      { id: "1", name: "calculator", arguments: '{"expression":"process.exit()"}', status: "pending" },
      async () => true,
    );
    expect(result.status).toBe("error");
  });

  it("requires approval for file tools and honors rejection", async () => {
    const result = await executeToolCall(
      { id: "1", name: "read_file", arguments: '{"path":"/etc/passwd"}', status: "pending" },
      async () => false,
    );
    expect(result.status).toBe("rejected");
  });

  it("errors on unknown tools", async () => {
    const result = await executeToolCall(
      { id: "1", name: "nope", arguments: "{}", status: "pending" },
      async () => true,
    );
    expect(result.status).toBe("error");
  });
});
