use futures_util::StreamExt;
use serde::Serialize;
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use tokio::io::AsyncWriteExt;
use tokio::process::{Child, Command};

const HF_SERVICE: &str = "huffy-local-suite";
const HF_ACCOUNT: &str = "huggingface-token";

#[derive(Default)]
pub struct AppState {
    pub llama_child: Mutex<Option<Child>>,
}

fn hf_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(HF_SERVICE, HF_ACCOUNT).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_hf_token() -> Option<String> {
    match hf_entry() {
        Ok(entry) => entry.get_password().ok(),
        Err(_) => None,
    }
}

#[tauri::command]
pub fn set_hf_token(token: Option<String>) -> Result<(), String> {
    let entry = hf_entry()?;
    match token {
        Some(t) if !t.trim().is_empty() => entry.set_password(t.trim()).map_err(|e| e.to_string()),
        _ => {
            let _ = entry.delete_credential();
            Ok(())
        }
    }
}

fn model_dirs(app: &AppHandle) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    if let Ok(data) = app.path().app_data_dir() {
        dirs.push(data.join("models"));
    }
    if let Some(home) = dirs::home_dir() {
        dirs.push(home.join(".cache/huggingface/hub"));
        dirs.push(home.join(".ollama/models"));
        dirs.push(home.join("models"));
    }
    dirs
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalModelFile {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
}

fn collect_gguf(dir: &Path, out: &mut Vec<LocalModelFile>, depth: usize) {
    if depth > 6 {
        return;
    }
    let entries = match std::fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return,
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_gguf(&path, out, depth + 1);
        } else if path.extension().map(|e| e == "gguf").unwrap_or(false) {
            let size = entry.metadata().map(|m| m.len()).unwrap_or(0);
            out.push(LocalModelFile {
                name: entry.file_name().to_string_lossy().to_string(),
                path: path.to_string_lossy().to_string(),
                size_bytes: size,
            });
        }
    }
}

#[tauri::command]
pub fn scan_gguf_models(app: AppHandle) -> Vec<LocalModelFile> {
    let mut out = Vec::new();
    for dir in model_dirs(&app) {
        collect_gguf(&dir, &mut out, 0);
    }
    out.sort_by(|a, b| a.name.cmp(&b.name));
    out.dedup_by(|a, b| a.path == b.path);
    out
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub downloaded: u64,
    pub total: Option<u64>,
}

#[tauri::command]
pub async fn download_hf_file(
    app: AppHandle,
    model_id: String,
    filename: String,
    on_progress: tauri::ipc::Channel<DownloadProgress>,
) -> Result<String, String> {
    let safe_name = Path::new(&filename)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| filename.clone());
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let dest_dir = data_dir.join("models").join(model_id.replace('/', "_"));
    tokio::fs::create_dir_all(&dest_dir).await.map_err(|e| e.to_string())?;
    let dest = dest_dir.join(&safe_name);

    let url = format!(
        "https://huggingface.co/{}/resolve/main/{}",
        model_id, filename
    );
    let mut builder = reqwest::Client::new().get(&url);
    if let Ok(entry) = hf_entry() {
        if let Ok(token) = entry.get_password() {
            if !token.is_empty() {
                builder = builder.bearer_auth(token);
            }
        }
    }
    let response = builder.send().await.map_err(|e| e.to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "Hugging Face download failed: HTTP {}",
            response.status()
        ));
    }
    let total = response.content_length();
    let mut file = tokio::fs::File::create(&dest)
        .await
        .map_err(|e| e.to_string())?;
    let mut stream = response.bytes_stream();
    let mut downloaded: u64 = 0;
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| e.to_string())?;
        downloaded += chunk.len() as u64;
        file.write_all(&chunk).await.map_err(|e| e.to_string())?;
        let _ = on_progress.send(DownloadProgress { downloaded, total });
    }
    file.flush().await.map_err(|e| e.to_string())?;
    Ok(dest.to_string_lossy().to_string())
}

#[tauri::command]
pub fn delete_local_model(path: String) -> Result<(), String> {
    let p = Path::new(&path);
    if p.extension().map(|e| e == "gguf").unwrap_or(false) {
        std::fs::remove_file(p).map_err(|e| e.to_string())
    } else {
        Err("Refusing to delete non-GGUF path".to_string())
    }
}

#[tauri::command]
pub async fn start_llama_server(
    state: State<'_, AppState>,
    model_path: String,
    port: String,
) -> Result<String, String> {
    {
        let guard = state.llama_child.lock().map_err(|e| e.to_string())?;
        if guard.is_some() {
            return Ok(format!("llama-server already running on port {}", port));
        }
    }
    let binary = find_llama_server().ok_or_else(|| {
        "llama-server not found. Install llama.cpp (brew install llama.cpp) or place it next to the app.".to_string()
    })?;
    let mut cmd = Command::new(&binary);
    cmd.arg("--model")
        .arg(&model_path)
        .arg("--port")
        .arg(&port)
        .arg("--host")
        .arg("127.0.0.1")
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let child = cmd.spawn().map_err(|e| e.to_string())?;
    let mut guard = state.llama_child.lock().map_err(|e| e.to_string())?;
    *guard = Some(child);
    Ok(format!("llama-server started on port {}", port))
}

#[tauri::command]
pub async fn stop_llama_server(state: State<'_, AppState>) -> Result<(), String> {
    let child = {
        let mut guard = state.llama_child.lock().map_err(|e| e.to_string())?;
        guard.take()
    };
    if let Some(mut child) = child {
        let _ = child.kill().await;
    }
    Ok(())
}

fn find_llama_server() -> Option<PathBuf> {
    let candidates = [
        "llama-server",
        "/opt/homebrew/bin/llama-server",
        "/usr/local/bin/llama-server",
    ];
    for c in candidates {
        if c.contains('/') {
            if Path::new(c).exists() {
                return Some(PathBuf::from(c));
            }
        } else {
            return Some(PathBuf::from(c));
        }
    }
    None
}

#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    let meta = std::fs::metadata(p).map_err(|e| e.to_string())?;
    if meta.len() > 2_000_000 {
        return Err("File too large (max 2 MB)".to_string());
    }
    std::fs::read_to_string(p).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn list_directory(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    let mut lines = Vec::new();
    for entry in std::fs::read_dir(p).map_err(|e| e.to_string())?.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let kind = entry
            .metadata()
            .map(|m| if m.is_dir() { "dir" } else { "file" })
            .unwrap_or("?");
        lines.push(format!("{} {}", kind, name));
    }
    lines.sort();
    Ok(lines.join("\n"))
}

#[allow(dead_code)]
fn _unused(_: HashMap<String, String>) {}
