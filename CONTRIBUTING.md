# Contributing to Huffy Local Suite

Thanks for your interest in Huffy Local Suite, an open-source project by **Huffaker Computer**.
Contributions of code, docs, bug reports, and ideas are welcome.

## Getting started

1. Fork the repository and clone your fork.
2. Install prerequisites: Node.js 20+, Rust stable (`rustup`), and platform Tauri deps
   (see [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)).
3. `npm install`, then `npm run tauri dev`.

## Workflow

- Create a branch from `main`: `feat/…`, `fix/…`, `docs/…`.
- Keep changes focused; add tests for new behavior (`npm test`, `cargo test` in `src-tauri`).
- Run checks before pushing: `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`.
- Sign off commits with DCO: `git commit -s` (adds `Signed-off-by`).
- Open a pull request describing what changed and how you verified it.

## Guidelines

- **Local-first:** no telemetry, no accounts, no cloud calls by default. New network
  features must be opt-in and documented.
- **Engine adapters** live in `src/lib/engines.ts` behind the unified `EngineAdapter`
  interface. Add contract tests with mocked HTTP.
- **Secrets** (HF tokens, API keys) go through the Rust keychain commands — never
  plaintext in SQLite, localStorage, or logs.
- **File tools** must require user approval. Never execute model-supplied code paths
  without consent.
- Match existing style: TypeScript strict, Rust `cargo fmt`/`clippy` clean.

## Reporting bugs

Use the issue templates. Include OS, engine + model, steps to reproduce, and relevant
log output (redact tokens/paths you don't want to share).

## Security

Please do **not** open public issues for vulnerabilities — see [SECURITY.md](SECURITY.md).

## Code of conduct

This project follows the [Contributor Covenant](CODE_OF_CONDUCT.md). Be kind and constructive.
