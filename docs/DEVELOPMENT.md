# Development Guide

Huffy Local Suite is developed in the open by **Huffaker Computer**.

## Prerequisites

- Node.js 20+ and npm
- Rust stable via [rustup](https://rustup.rs)
- Platform Tauri dependencies:
  - macOS: Xcode Command Line Tools (`xcode-select --install`)
  - Windows: Microsoft C++ Build Tools + WebView2
  - Linux: `webkit2gtk-4.1`, `libsoup-3.0`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf` (see Tauri docs)
- Optional engines for manual testing: [Ollama](https://ollama.com), LM Studio, llama.cpp

## Run

```bash
npm install
npm run tauri dev
```

Frontend-only (browser preview, no Tauri APIs):

```bash
npm run dev   # http://localhost:5173
```

## Checks

```bash
npm run lint        # oxlint
npm run typecheck   # tsc
npm test            # vitest
npm run build       # production frontend
cargo check --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml
```

## Project layout

```
src/
  components/   React views (Chat, Models, Documents, Personas, Settings, MCP)
  lib/          types, db (SQLite), engines, huggingface, rag, tools, voice, chat
  store/        Zustand app store
src-tauri/
  src/lib.rs        Tauri builder + plugin registration
  src/commands.rs   Rust commands: keychain, GGUF scan/download, llama-server, file tools
docs/           Guides
.github/        CI workflows and templates
```

## Architecture notes

- Every engine implements the `EngineAdapter` interface in `src/lib/engines.ts`
  (`health`, `listModels`, `chatStream`, optional `embeddings`). The UI never talks
  to an engine directly.
- Rust owns machine-level concerns: processes, filesystem, OS keychain, downloads.
- SQLite (via tauri-plugin-sql) stores conversations, personas, engines, documents,
  chunks, MCP servers, and settings in the app data directory.
- Secrets: HF token via `keyring` crate (OS keychain). Engine API keys are kept in
  memory/config only — prefer keychain-backed storage for shared machines.

## Releases

Maintainers cut releases from tags (`vX.Y.Z`). CI builds signed installers per OS;
see `.github/workflows/release.yml`. Update `CHANGELOG.md` before tagging.
