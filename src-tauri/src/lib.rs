mod commands;

use commands::*;
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_log::Builder::default().level(log::LevelFilter::Info).build())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_http::init())
        .setup(|app| {
            if let Some(dir) = app.path().app_data_dir().ok() {
                let _ = std::fs::create_dir_all(dir.join("models"));
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_hf_token,
            set_hf_token,
            scan_gguf_models,
            download_hf_file,
            delete_local_model,
            start_llama_server,
            stop_llama_server,
            read_text_file,
            list_directory,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
