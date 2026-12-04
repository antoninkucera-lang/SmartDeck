// Na Windows nezobrazovat černé okno konzole u hotové aplikace
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::process::Command;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::{AppHandle, Manager, RunEvent, WebviewUrl, WebviewWindowBuilder, WindowEvent};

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

/// Znovu ukáže schované okno Studia a dá ho dopředu.
fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Ikonka v liště (Mac: nahoře u hodin, Windows: vpravo dole u hodin).
/// Díky ní Studio běží dál i se zavřeným oknem, takže NovaQ pořád
/// otevírá programy přímo, ne přes hledání.
fn create_tray(app: &tauri::App) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Otevřít NovaQ Studio", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Ukončit NovaQ Studio", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &separator, &quit])?;

    let tray = TrayIconBuilder::with_id("novaq")
        .tooltip("NovaQ Studio")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_window(app),
            "quit" => app.exit(0),
            _ => {}
        });

    // Mac: černobílá ikonka, kterou si macOS přebarví podle
    // světlého/tmavého režimu (jako ostatní ikonky v liště).
    #[cfg(target_os = "macos")]
    let tray =
        tray.icon_templated(tauri::image::Image::from_bytes(include_bytes!("../icons/tray.png"))?);

    // Windows: barevné logo aplikace. Levé kliknutí rovnou otevře okno,
    // menu je na pravém tlačítku (tak to na Windows bývá zvykem).
    #[cfg(not(target_os = "macos"))]
    let tray = {
        let mut tray = tray.show_menu_on_left_click(false).on_tray_icon_event(|icon, event| {
            if let tauri::tray::TrayIconEvent::Click {
                button: tauri::tray::MouseButton::Left,
                button_state: tauri::tray::MouseButtonState::Up,
                ..
            } = event
            {
                show_window(icon.app_handle());
            }
        });
        if let Some(icon) = app.default_window_icon() {
            tray = tray.icon(icon.clone());
        }
        tray
    };

    tray.build(app)?;
    Ok(())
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
            create_tray(app)?;
            Ok(())
        })
        // Křížek okno jen schová, Studio dál běží v liště.
        // Úplně se vypne přes ikonku → Ukončit (nebo Cmd+Q na Macu).
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("NovaQ Studio se nepodařilo spustit")
        .run(|app, event| {
            // Mac: kliknutí na ikonu v Docku schované okno zase ukáže
            #[cfg(target_os = "macos")]
            if let RunEvent::Reopen { .. } = event {
                show_window(app);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}
