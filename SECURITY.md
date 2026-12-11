# Security Policy

Huffy Local Suite is developed by **Huffaker Computer** and designed to be local-first:
conversations, documents, and secrets stay on your device.

## Reporting a vulnerability

Please report vulnerabilities privately — do **not** open a public issue.

- Use GitHub's private vulnerability reporting ("Report a vulnerability" under the
  repository's Security tab), or
- Contact Huffaker Computer through the repository owner profile.

Include steps to reproduce, affected versions/platforms, and impact. We aim to
acknowledge reports within 7 days.

## Supported versions

Only the latest release receives security fixes.

## Security design notes

- Hugging Face tokens and engine API keys are stored in the OS keychain
  (via the Rust backend), never in SQLite or logs.
- File-reading tools require explicit user approval per call.
- The app makes no network calls except to engines you configure and
  Hugging Face downloads you initiate. There is no telemetry.
- Model weights are downloaded from their publishers (Hugging Face / Ollama);
  verify hashes/signatures where available and respect each model's license.
