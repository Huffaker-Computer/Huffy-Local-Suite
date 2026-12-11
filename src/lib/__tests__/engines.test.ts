import { describe, expect, it, vi, afterEach } from "vitest";
import { OllamaAdapter, OpenAiCompatibleAdapter } from "../engines";
import type { ChatMessage, EngineConfig } from "../types";

const ollamaConfig: EngineConfig = {
  id: "ollama-test", kind: "ollama", name: "Ollama", baseUrl: "http://localhost:11434", enabled: true,
};

const compatConfig: EngineConfig = {
  id: "compat-test", kind: "openai-compatible", name: "LM Studio", baseUrl: "http://localhost:1234", enabled: true,
};

function sseResponse(lines: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      for (const line of lines) controller.enqueue(encoder.encode(line + "\n"));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

const messages: ChatMessage[] = [
  { id: "1", conversationId: "c1", role: "user", content: "hi", createdAt: 1 },
];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("OllamaAdapter", () => {
  it("streams tokens from /api/chat", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      sseResponse([
        JSON.stringify({ message: { content: "Hel" }, done: false }),
        JSON.stringify({ message: { content: "lo" }, done: true, prompt_eval_count: 3, eval_count: 2 }),
      ]),
    ));
    const adapter = new OllamaAdapter(ollamaConfig);
    const tokens: string[] = [];
    const result = await adapter.chatStream("llama3.2", messages, {}, (t) => tokens.push(t), new AbortController().signal);
    expect(result.content).toBe("Hello");
    expect(tokens).toEqual(["Hel", "lo"]);
    expect(result.usage?.totalTokens).toBe(5);
  });

  it("lists models from /api/tags", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      models: [{ name: "llama3.2:latest", size: 2000000000, details: { quantization_level: "Q4_K_M", parameter_size: "3B" } }],
    }), { status: 200 })));
    const adapter = new OllamaAdapter(ollamaConfig);
    const models = await adapter.listModels();
    expect(models).toHaveLength(1);
    expect(models[0].quantization).toBe("Q4_K_M");
    expect(models[0].sizeBytes).toBe(2000000000);
  });

  it("reports offline health when fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("connection refused"); }));
    const adapter = new OllamaAdapter(ollamaConfig);
    const health = await adapter.health();
    expect(health.online).toBe(false);
  });
});

describe("OpenAiCompatibleAdapter", () => {
  it("streams SSE deltas and stops at [DONE]", async () => {
    vi.stubGlobal("fetch", vi.fn(async () =>
      sseResponse([
        'data: {"choices":[{"delta":{"content":"Hi"}}]}',
        'data: {"choices":[{"delta":{"content":" there"}}]}',
        "data: [DONE]",
      ]),
    ));
    const adapter = new OpenAiCompatibleAdapter(compatConfig);
    const result = await adapter.chatStream("local-model", messages, {}, () => undefined, new AbortController().signal);
    expect(result.content).toBe("Hi there");
  });

  it("sends image_url content for vision messages", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { messages: { content: unknown }[] };
      expect(Array.isArray(body.messages[0].content)).toBe(true);
      return sseResponse(["data: [DONE]"]);
    });
    vi.stubGlobal("fetch", fetchMock);
    const adapter = new OpenAiCompatibleAdapter(compatConfig);
    await adapter.chatStream(
      "vision-model",
      [{ ...messages[0], images: ["data:image/png;base64,abc"] }],
      {},
      () => undefined,
      new AbortController().signal,
    );
    expect(fetchMock).toHaveBeenCalled();
  });
});
