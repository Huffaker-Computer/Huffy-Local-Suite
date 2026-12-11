# Third-Party Notices

Huffy Local Suite by Huffaker Computer is licensed under Apache-2.0 (see LICENSE).
It builds on the following open-source projects, each under its own license:

| Component | License | Notes |
| --- | --- | --- |
| Tauri 2 | MIT / Apache-2.0 | Desktop framework |
| React | MIT | UI library |
| Vite | MIT | Build tool |
| Tailwind CSS | MIT | Styling |
| Zustand | MIT | State management |
| react-markdown / remark-gfm / rehype-highlight | MIT | Markdown rendering |
| highlight.js | BSD-3-Clause | Syntax highlighting |
| lucide-react | ISC | Icons |
| pdfjs-dist (PDF.js) | Apache-2.0 | PDF text extraction for RAG |
| @huggingface/transformers | Apache-2.0 | In-browser models/embeddings |
| reqwest, tokio, serde, keyring, dirs (Rust) | MIT / Apache-2.0 | Backend |

External engines are **not bundled** and retain their own licenses; Huffy Local Suite
connects to them over localhost HTTP:

- Ollama, llama.cpp, MLX-LM, LM Studio, vLLM — user-installed.

Model weights downloaded from Hugging Face Hub or pulled via Ollama are **not**
redistributed by this project and remain under each model's license (which may be
restrictive or non-commercial). The app surfaces license tags where available;
always check the model card before use.
