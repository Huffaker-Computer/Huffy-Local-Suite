# Huffy Local Suite

**Local-first AI chat for macOS, Windows, and Linux — by Huffaker Computer.**

Huffy Local Suite emulates the ChatGPT / Claude / Gemini chat experience while running
inference entirely on your machine. Connect Ollama, llama.cpp, MLX, LM Studio, vLLM,
Hugging Face models, or in-browser Transformers.js models — no account, no telemetry,
no cloud required.

![License](https://img.shields.io/badge/license-Apache--2.0-blue)
![Platforms](https://img.shields.io/badge/platforms-macOS%20%7C%20Windows%20%7C%20Linux-lightgrey)

## Features

- **ChatGPT/Claude/Gemini-style UI** — streaming Markdown with code highlighting, edit & resend, regenerate, stop, copy, export (Markdown/JSON)
- **Multiple local engines** — Ollama, llama.cpp (GGUF), MLX-LM (Apple Silicon), LM Studio / any OpenAI-compatible server, vLLM, Transformers.js (in-browser)
- **Model manager** — installed models, disk usage, quant/parameter info; pull from the Ollama library; browse & download GGUF models from Hugging Face Hub with progress
- **Multi-model compare** — ask the same prompt to several models side by side
- **Personas & system prompts** — reusable presets (Code Reviewer, Writer, Tutor…) plus your own
- **Documents (RAG)** — index PDFs/text locally, chat with citations
- **Multimodal & voice** — image attachments for vision models, voice input, read-aloud
- **Tools & MCP** — built-in local tools with approval prompts, MCP server configuration
- **Private by design** — SQLite on your device, secrets in the OS keychain, offline-first, zero telemetry

## Quick start

### Prerequisites

- [Ollama](https://ollama.com) (recommended engine) — `ollama pull llama3.2`
- Node.js 20+ and Rust (for building from source)

### Run from source

```bash
npm install
npm run tauri dev
```

### Build installers

```bash
npm run tauri build
```

Produces `.dmg` (macOS), `.msi`/`.exe` (Windows), and `.AppImage`/`.deb` (Linux) under `src-tauri/target/release/bundle/`.

## Engines

| Engine | Default URL | Notes |
| --- | --- | --- |
| Ollama | `http://localhost:11434` | Pull models from the Ollama library in-app |
| LM Studio | `http://localhost:1234` | OpenAI-compatible local server |
| llama.cpp | `http://localhost:8080` | `llama-server` sidecar or external server; GGUF files scanned automatically |
| MLX-LM | `http://localhost:8080` | Apple Silicon native |
| vLLM | `http://localhost:8000` | OpenAI-compatible server |
| Transformers.js | in-browser | Small models + embeddings via WebGPU/WASM |

Add or edit engines in **Settings**. Hugging Face tokens (for gated models) are stored in your OS keychain.

## Development

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). Contributions welcome — see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0. See [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
Model weights downloaded from Hugging Face / Ollama remain under their own licenses — check each model card.

---

© 2026 Huffaker Computer. Huffy Local Suite is an independent open-source project and is not affiliated with OpenAI, Anthropic, Google, Ollama, or Hugging Face.
