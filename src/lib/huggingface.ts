import { invoke } from "@tauri-apps/api/core";
import type { ModelInfo } from "./types";

export interface HfModel {
  id: string;
  author: string;
  downloads: number;
  likes: number;
  tags: string[];
  pipelineTag?: string;
  library?: string;
  gated?: string | false;
  lastModified?: string;
}

export interface HfFile {
  rfilename: string;
  size?: number;
  lfs?: { size: number; oid: string };
}

export interface HfModelDetail {
  id: string;
  author: string;
  pipelineTag?: string;
  tags: string[];
  cardData?: { license?: string; language?: string | string[] };
  siblings: HfFile[];
  gated?: string | false;
  downloads: number;
  likes: number;
}

const HF_API = "https://huggingface.co/api";

async function hfHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  try {
    const token = await invoke<string | null>("get_hf_token");
    if (token) headers["Authorization"] = `Bearer ${token}`;
  } catch { /* browser/dev mode */ }
  return headers;
}

export async function searchHfModels(query: string, limit = 24): Promise<HfModel[]> {
  const params = new URLSearchParams({ search: query, limit: String(limit), sort: "downloads", direction: "-1", full: "false" });
  const res = await fetch(`${HF_API}/models?${params.toString()}`, { headers: await hfHeaders() });
  if (!res.ok) throw new Error(`Hugging Face search failed: HTTP ${res.status}`);
  const data = (await res.json()) as HfModel[];
  return data;
}

export async function searchGgufModels(query: string, limit = 24): Promise<HfModel[]> {
  const params = new URLSearchParams({ search: query, limit: String(limit), sort: "downloads", direction: "-1", filter: "gguf" });
  const res = await fetch(`${HF_API}/models?${params.toString()}`, { headers: await hfHeaders() });
  if (!res.ok) throw new Error(`Hugging Face search failed: HTTP ${res.status}`);
  return (await res.json()) as HfModel[];
}

export async function getHfModelDetail(modelId: string): Promise<HfModelDetail> {
  const res = await fetch(`${HF_API}/models/${modelId}`, { headers: await hfHeaders() });
  if (!res.ok) throw new Error(`Hugging Face model fetch failed: HTTP ${res.status}`);
  return (await res.json()) as HfModelDetail;
}

export function ggufFiles(detail: HfModelDetail): HfFile[] {
  return detail.siblings.filter((f) => f.rfilename.toLowerCase().endsWith(".gguf"));
}

export function fileSize(f: HfFile): number | undefined {
  return f.lfs?.size ?? f.size;
}

export async function downloadHfFile(
  modelId: string,
  filename: string,
  onProgress?: (downloaded: number, total?: number) => void,
): Promise<string> {
  return invoke<string>("download_hf_file", {
    modelId,
    filename,
    onProgress: onProgress ? (p: { downloaded: number; total?: number }) => onProgress(p.downloaded, p.total) : undefined,
  });
}

export function hfModelToInfo(m: HfModel): ModelInfo {
  return {
    id: m.id, engineId: "huggingface", name: m.id, hfId: m.id,
    source: "huggingface", license: m.tags.find((t) => t.startsWith("license:"))?.replace("license:", ""),
  };
}
