import type { RagChunk } from "./types";

export function chunkText(text: string, maxChars = 1200, overlap = 150): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const chunks: string[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + maxChars, normalized.length);
    if (end < normalized.length) {
      const breakAt = normalized.lastIndexOf("\n", end);
      if (breakAt > start + maxChars * 0.5) end = breakAt;
    }
    const slice = normalized.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= normalized.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

function tokenize(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const tok of text.toLowerCase().match(/[a-z0-9_]+/g) ?? []) {
    counts.set(tok, (counts.get(tok) ?? 0) + 1);
  }
  return counts;
}

function cosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of a) {
    normA += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) normB += v * v;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function retrieveChunks(
  query: string,
  chunks: { documentId: string; text: string; chunkIndex: number }[],
  topK = 5,
): RagChunk[] {
  const q = tokenize(query);
  return chunks
    .map((c) => ({ id: `${c.documentId}_${c.chunkIndex}`, ...c, score: cosine(q, tokenize(c.text)) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}

export function buildRagContext(chunks: RagChunk[]): string {
  if (chunks.length === 0) return "";
  const parts = chunks.map((c, i) => `[Source ${i + 1}]\n${c.text}`);
  return `Use the following document excerpts to answer. Cite sources like [Source 1].\n\n${parts.join("\n\n")}`;
}

export async function extractTextFromFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const mod = await import("pdfjs-dist");
    const buf = await file.arrayBuffer();
    const pdf = await mod.getDocument({ data: buf }).promise;
    const pages: string[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map((it) => ("str" in it ? it.str : "")).join(" "));
    }
    return pages.join("\n\n");
  }
  return file.text();
}
