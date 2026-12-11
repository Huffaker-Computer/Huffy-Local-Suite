import { describe, expect, it } from "vitest";
import { buildRagContext, chunkText, retrieveChunks } from "../rag";

describe("chunkText", () => {
  it("returns empty for empty text", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   ")).toEqual([]);
  });

  it("keeps short text as one chunk", () => {
    expect(chunkText("hello world")).toEqual(["hello world"]);
  });

  it("splits long text with overlap", () => {
    const text = "a".repeat(3000);
    const chunks = chunkText(text, 1200, 150);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1200);
  });
});

describe("retrieveChunks", () => {
  const chunks = [
    { documentId: "d1", text: "The cat sat on the mat and slept all day", chunkIndex: 0 },
    { documentId: "d1", text: "Quantum computers use qubits and superposition", chunkIndex: 1 },
    { documentId: "d2", text: "Cooking pasta requires boiling salted water", chunkIndex: 0 },
  ];

  it("ranks the most relevant chunk first", () => {
    const hits = retrieveChunks("what is a qubits superposition?", chunks, 2);
    expect(hits[0].text).toContain("qubits");
  });

  it("returns empty when nothing matches", () => {
    expect(retrieveChunks("zzzzqqqq", chunks)).toEqual([]);
  });
});

describe("buildRagContext", () => {
  it("formats sources with citations", () => {
    const ctx = buildRagContext([{ id: "c1", documentId: "d1", text: "hello", score: 0.9, chunkIndex: 0 }]);
    expect(ctx).toContain("[Source 1]");
    expect(ctx).toContain("hello");
  });

  it("returns empty string for no chunks", () => {
    expect(buildRagContext([])).toBe("");
  });
});
