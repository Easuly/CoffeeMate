// 릴리스 빌드에서 콘솔 창 숨기기
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod updater;

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::window::{Color, Effect, EffectsBuilder};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_window_state::StateFlags;

static UPDATING: AtomicBool = AtomicBool::new(false);

/// 업데이트 중 표시: busy=true면 말풍선이 계속 떠 있음, pct는 진행률
fn notify_busy(app: &AppHandle, busy: bool, text: &str) {
    let _ = app.emit("update-busy", serde_json::json!({ "busy": busy, "text": text }));
}

/// 새 버전 확인 → 있으면 받아서 교체하고 다시 켬. 반환: 사람이 읽을 상태 문구
fn run_update(app: &AppHandle) -> String {
    if UPDATING.swap(true, Ordering::SeqCst) {
        return "이미 업데이트 중이에요".into();
    }
    let result = match updater::check() {
        Ok(None) => format!("최신 버전이에요 (v{})", updater::current()),
        Ok(Some(rel)) => {
            // 업데이트 중에는 설정 창을 닫고 캐릭터(또는 하얀 박스) 말풍선으로만 안내
            if let Some(w) = app.get_webview_window("settings") {
                let _ = w.close();
            }
            notify_busy(app, true, &format!("업데이트 중이에요…\nv{} 받는 중", rel.version));
            let v = rel.version.clone();
            let progress_app = app.clone();
            match updater::apply(&rel, move |pct| {
                notify_busy(&progress_app, true, &format!("업데이트 중이에요… {pct}%\nv{v} 받는 중"));
            }) {
                Ok(()) => {
                    notify_busy(app, true, &format!("업데이트 중이에요\nv{} 설치 완료, 다시 켤게요", rel.version));
                    std::thread::sleep(Duration::from_millis(1500));
                    app.exit(0);
                    format!("v{} 설치 완료", rel.version)
                }
                Err(e) => {
                    notify_busy(app, false, "");
                    let msg = format!("업데이트 실패: {e}");
                    let _ = app.emit("update-status", msg.clone());
                    msg
                }
            }
        }
        Err(e) => e,
    };
    UPDATING.store(false, Ordering::SeqCst);
    result
}

/// 앱 정보 (버전, 방금 업데이트됐는지)
#[tauri::command]
fn app_info() -> serde_json::Value {
    serde_json::json!({
        "version": updater::current(),
        "updated": std::env::args().any(|a| a == "--updated"),
    })
}

/// 지금 업데이트 확인 (우클릭 메뉴)
#[tauri::command]
async fn check_update(app: AppHandle) -> String {
    tauri::async_runtime::spawn_blocking(move || run_update(&app)).await.unwrap_or_else(|e| e.to_string())
}

/// 설정 창 만들기/앞으로 가져오기 (메인 스레드가 아닌 곳에서 불러야 Windows에서 멈추지 않음)
fn show_settings(app: &AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("settings") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("mate.html".into()))
        .title("CoffeeMate 설정")
        .inner_size(980.0, 720.0)
        .min_inner_size(860.0, 600.0)
        .max_inner_size(1280.0, 900.0)
        .center()
        // 최대화 막기 (크기 조절은 가능)
        .maximizable(false)
        // Windows 아크릴(뒤가 흐리게 비치는 유리) 효과
        .transparent(true)
        .effects(
            EffectsBuilder::new()
                .effect(Effect::Acrylic)
                .color(Color(18, 20, 28, 190))
                .build(),
        )
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// 설정 창 열기 — async 명령이라 별도 스레드에서 실행됨
/// (Windows에서 동기 명령 안에서 창을 만들면 교착으로 앱이 멈춤)
#[tauri::command]
async fn open_settings(app: AppHandle) -> Result<(), String> {
    show_settings(&app)
}

/// Windows 시작 시 자동 실행 여부
#[tauri::command]
fn autostart_get(app: AppHandle) -> bool {
    use tauri_plugin_autostart::ManagerExt;
    app.autolaunch().is_enabled().unwrap_or(false)
}

#[tauri::command]
fn autostart_set(app: AppHandle, enabled: bool) -> Result<bool, String> {
    use tauri_plugin_autostart::ManagerExt;
    let al = app.autolaunch();
    let r = if enabled { al.enable() } else { al.disable() };
    r.map_err(|e| e.to_string())?;
    Ok(al.is_enabled().unwrap_or(false))
}

/// 프로그램 종료
#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        // 두 번 실행하면 캐릭터를 하나 더 띄우지 않고 설정 창을 엶
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            let app = app.clone();
            std::thread::spawn(move || {
                let _ = show_settings(&app);
            });
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        // 캐릭터 창 위치만 기억 (크기는 설정값으로 정함)
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::POSITION)
                .with_denylist(&["settings"])
                .build(),
        )
        .setup(|app| {
            updater::cleanup();
            // 켜고 10초 뒤, 그 뒤로 3시간마다 새 버전 확인 (디버그 빌드에서는 안 함)
            if !cfg!(debug_assertions) {
                let handle = app.handle().clone();
                let just_updated = std::env::args().any(|a| a == "--updated");
                std::thread::spawn(move || {
                    if just_updated {
                        std::thread::sleep(Duration::from_secs(3 * 60 * 60));
                    }
                    std::thread::sleep(Duration::from_secs(10));
                    loop {
                        let _ = run_update(&handle);
                        std::thread::sleep(Duration::from_secs(3 * 60 * 60));
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![open_settings, quit_app, autostart_get, autostart_set, app_info, check_update])
        .run(tauri::generate_context!())
        .expect("CoffeeMate 실행 오류");
}
