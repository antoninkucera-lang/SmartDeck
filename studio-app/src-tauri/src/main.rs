// Na Windows nezobrazovat černé okno konzole u hotové aplikace
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::Command;
use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::{WebviewUrl, WebviewWindowBuilder};

/// Otevře program podle cesty (volá ho Studio, když NovaQ pošle "launch").
/// Cestu nastavuješ ve Studiu v Kompatibilitě, NovaQ posílá jen ID programu.
#[tauri::command]
fn launch_app(path: String) -> Result<(), String> {
    let path = path.trim();
    if path.is_empty() {
        return Err("chybí cesta k programu".into());
    }
    if !std::path::Path::new(path).exists() {
        return Err(format!("soubor neexistuje: {path}"));
    }

    // Mac: "open" otevře .app i soubory
    #[cfg(target_os = "macos")]
    let result = Command::new("open").arg(path).spawn();

    // Windows: Průzkumník otevře .exe i zástupce (.lnk)
    #[cfg(target_os = "windows")]
    let result = Command::new("explorer").arg(path).spawn();

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let result = Command::new("xdg-open").arg(path).spawn();

    result.map(|_| ()).map_err(|e| e.to_string())
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![launch_app])
        .setup(|app| {
            // Hlavní okno s UI ze složky studio/
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("NovaQ Studio")
                .inner_size(1320.0, 860.0)
                .min_inner_size(1100.0, 680.0)
                // Záloha → Uložit do souboru: bez tohohle by aplikace stahování
                // zahodila. Soubor se uloží do složky Stažené soubory.
                .on_download(|_webview, _event| true)
                // Studio musí slyšet NovaQ, i když je okno na pozadí nebo
                // schované. Jinak ho macOS uspí a programy se otevírají
                // jen přes hledání. (Funguje na macOS 14+, na Windows se
                // tohle nastavení ignoruje.)
                .background_throttling(BackgroundThrottlingPolicy::Disabled)
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("NovaQ Studio se nepodařilo spustit");
}
