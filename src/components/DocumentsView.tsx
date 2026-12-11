import { useRef, useState } from "react";
import { FileText, Trash2, Upload } from "lucide-react";
import { useAppStore } from "../store/appStore";
import { formatBytes, uid } from "../lib/types";
import { chunkText, extractTextFromFile } from "../lib/rag";
import { deleteDocument, insertDocument } from "../lib/db";

export function DocumentsView() {
  const { documents, setDocuments } = useAppStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function addFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const added = [];
      for (const file of Array.from(files)) {
        const text = await extractTextFromFile(file);
        const chunks = chunkText(text);
        const doc = {
          id: uid("doc"), name: file.name, mimeType: file.type || "text/plain",
          sizeBytes: file.size, chunkCount: chunks.length, createdAt: Date.now(),
        };
        await insertDocument(doc, chunks);
        added.push(doc);
      }
      setDocuments([...added, ...documents]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try { await deleteDocument(id); } catch { /* browser mode */ }
    setDocuments(documents.filter((d) => d.id !== id));
  }

  return (
    <div className="min-w-0 flex-1 overflow-y-auto p-6">
      <div className="mx-auto max-w-3xl">
        <h1 className="text-xl font-semibold">Documents (RAG)</h1>
        <p className="pb-4 text-sm text-neutral-500">
          Index PDFs and text files locally. Toggle RAG in chat (book icon) and answers will cite your documents.
        </p>
        <input ref={inputRef} type="file" multiple accept=".pdf,.txt,.md,.markdown,.json,.csv,.log,text/*" hidden onChange={(e) => void addFiles(e.target.files)} />
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); void addFiles(e.dataTransfer.files); }}
          className="rounded-2xl border border-dashed border-black/20 dark:border-white/20 p-8 text-center"
        >
          <Upload className="mx-auto text-neutral-400" size={28} />
          <p className="pt-2 text-sm">Drag & drop files here, or</p>
          <button onClick={() => inputRef.current?.click()} disabled={busy} className="mt-2 rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-black">
            {busy ? "Indexing…" : "Choose files"}
          </button>
          {error && <p className="pt-2 text-sm text-red-600">{error}</p>}
        </div>
        <ul className="mt-4 divide-y divide-black/5 dark:divide-white/5 rounded-xl border border-black/10 dark:border-white/10">
          {documents.length === 0 && <li className="px-4 py-6 text-sm text-neutral-500">No documents indexed yet.</li>}
          {documents.map((d) => (
            <li key={d.id} className="flex items-center gap-3 px-4 py-3">
              <FileText size={18} className="shrink-0 text-neutral-400" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{d.name}</p>
                <p className="text-xs text-neutral-500">{formatBytes(d.sizeBytes)} · {d.chunkCount} chunk(s)</p>
              </div>
              <button onClick={() => void remove(d.id)} className="rounded-lg p-2 text-neutral-500 hover:bg-red-500/10 hover:text-red-600" aria-label={`Delete ${d.name}`}>
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
