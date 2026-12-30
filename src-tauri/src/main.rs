// 릴리스 빌드에서 콘솔 창 숨기기
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod updater;

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::window::Color;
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

/// 리눅스: 마우스가 닿는 영역을 캐릭터 모양 사각형들로 정함. 나머지는 클릭이 뒤 창으로 통과.
/// (Wayland에서는 창 밖의 커서 위치를 알 수 없어서, Windows처럼 '무시 켰다 끄기'를 하면 다시 못 켜고 갇힘)
#[tauri::command]
fn set_hit_region(window: tauri::WebviewWindow, rects: Vec<[i32; 4]>) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        let w = window.clone();
        window
            .run_on_main_thread(move || {
                use gtk::{cairo::{RectangleInt, Region}, prelude::*};
                let Some(gdk) = w.gtk_window().ok().and_then(|g| g.window()) else { return };
                let rects: Vec<_> = rects.iter().map(|r| RectangleInt::new(r[0], r[1], r[2], r[3])).collect();
                gdk.input_shape_combine_region(&Region::create_rectangles(&rects), 0, 0);
            })
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(target_os = "linux"))]
    let _ = (window, rects);
    Ok(())
}

/// 캐릭터 파일을 다운로드 폴더에 저장하고 저장한 경로를 돌려줌
/// (맥·리눅스의 웹뷰는 페이지에서 만든 파일을 내려받지 못함)
#[tauri::command]
async fn save_download(app: AppHandle, name: String, text: String) -> Result<String, String> {
    let dir = app.path().download_dir().or_else(|_| app.path().home_dir().map(|h| h.join("Downloads"))).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let name: String = name.chars().map(|c| if c.is_control() || "\\/:*?\"<>|".contains(c) { '_' } else { c }).collect();
    let name = name.trim_start_matches('.');
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, "coffeemate"));
    for n in 1..1000 {
        let path = dir.join(if n == 1 { format!("{stem}.{ext}") } else { format!("{stem} ({n}).{ext}") });
        // 이미 있는 파일은 덮어쓰지 않음
        match std::fs::OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut f) => {
                std::io::Write::write_all(&mut f, text.as_bytes()).map_err(|e| e.to_string())?;
                return Ok(path.display().to_string());
            }
            Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("같은 이름의 파일이 너무 많아요".into())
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
    let builder = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("mate.html".into()))
        .title("CoffeeMate 설정")
        .inner_size(980.0, 720.0)
        .min_inner_size(860.0, 600.0)
        .max_inner_size(1280.0, 900.0)
        .center()
        // 최대화 막기 (크기 조절은 가능)
        .maximizable(false)
        // 불투명 창 + CSS 배경: 아크릴은 창 크기를 키우면 예전 크기만큼만 칠해지는 문제가 있어서 뺌
        .background_color(Color(18, 20, 27, 255));
    // 그림 파일을 설정 창에 끌어다 놓는 것은 화면(HTML) 쪽에서 직접 받음 (리눅스는 forward_dropped_file)
    #[cfg(not(target_os = "linux"))]
    let builder = builder.disable_drag_drop_handler();
    // 맥은 제목 표시줄이 시스템 테마를 따라 하얗게 나와서 어두운 화면에 맞춤
    #[cfg(target_os = "macos")]
    let builder = builder.theme(Some(tauri::Theme::Dark));
    builder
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

/// 친구(보관함 캐릭터) 창 하나 더 띄우기. 창 이름이 buddy-<id>라서 화면 쪽에서 어떤 캐릭터인지 앎
#[tauri::command]
async fn open_buddy(app: AppHandle, id: String) -> Result<(), String> {
    if id.is_empty() || id.len() > 24 || !id.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("잘못된 캐릭터 id".into());
    }
    let label = format!("buddy-{id}");
    if app.get_webview_window(&label).is_some() {
        return Ok(());
    }
    if app.webview_windows().keys().filter(|k| k.starts_with("buddy-")).count() >= 4 {
        return Err("친구는 4마리까지 띄울 수 있어요".into());
    }
    WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("mate.html".into()))
        .title("CoffeeMate")
        .inner_size(250.0, 300.0)
        .transparent(true)
        .decorations(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .resizable(false)
        .maximizable(false)
        .shadow(false)
        .focused(false)
        .accept_first_mouse(true)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
async fn close_buddy(app: AppHandle, id: String) {
    if let Some(w) = app.get_webview_window(&format!("buddy-{id}")) {
        let _ = w.close();
    }
}

/// 컴퓨터를 켤 때 자동 실행 여부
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

/// 창을 옮기면 잠시 뒤 위치를 저장. 맥·리눅스는 로그아웃할 때 앱을 바로 끝내서 종료 시점 저장만으로는 위치를 잃음
fn save_position_after_move(app: &AppHandle) {
    use tauri_plugin_window_state::AppHandleExt;
    if cfg!(windows) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let read = |app: &AppHandle| -> Vec<(String, i32, i32)> {
            let mut v: Vec<_> = app
                .webview_windows()
                .into_iter()
                .filter(|(k, _)| k != "settings")
                .filter_map(|(k, w)| w.outer_position().ok().map(|p| (k, p.x, p.y)))
                .collect();
            v.sort();
            v
        };
        std::thread::sleep(Duration::from_secs(5));
        let mut last = read(&app);
        loop {
            std::thread::sleep(Duration::from_secs(5));
            let now = read(&app);
            if now != last {
                last = now;
                let _ = app.save_window_state(StateFlags::POSITION);
            }
        }
    });
}

/// 리눅스: 웹뷰가 끌어다 놓은 파일의 내용을 페이지에 주지 않아서, 여기서 읽어 설정 창에 전달
#[cfg(target_os = "linux")]
fn forward_dropped_file(window: &tauri::Window, event: &tauri::WindowEvent) {
    use base64::Engine;
    let tauri::WindowEvent::DragDrop(tauri::DragDropEvent::Drop { paths, .. }) = event else { return };
    let Some(path) = paths.first().cloned() else { return };
    if window.label() != "settings" {
        return;
    }
    let app = window.app_handle().clone();
    std::thread::spawn(move || {
        if !std::fs::metadata(&path).is_ok_and(|m| m.is_file() && m.len() < 80_000_000) {
            return;
        }
        if let Ok(bytes) = std::fs::read(&path) {
            let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            let data = base64::engine::general_purpose::STANDARD.encode(bytes);
            let _ = app.emit_to("settings", "dropped-file", serde_json::json!({ "name": name, "data": data }));
        }
    });
}

/// 리눅스: GTK가 켜지기 전에 정해야 하는 환경 설정
#[cfg(target_os = "linux")]
fn linux_env() {
    let unset = |k: &str| std::env::var_os(k).is_none();
    // Wayland는 앱이 창 위치나 '항상 위'를 정할 수 없음 → XWayland가 있으면 X11 방식으로 실행
    if unset("GDK_BACKEND") && !unset("DISPLAY") {
        std::env::set_var("GDK_BACKEND", "x11");
    }
    // NVIDIA 드라이버에서 창이 하얗게 비거나 꺼지는 WebKitGTK 문제 피하기
    if unset("WEBKIT_DISABLE_DMABUF_RENDERER") && std::path::Path::new("/proc/driver/nvidia/version").exists() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    linux_env();
    #[allow(unused_mut)]
    let mut app = tauri::Builder::default()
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
            save_position_after_move(app.handle());
            // 새 버전 확인 (디버그 빌드에서는 안 함):
            // 켜고 1분 뒤 → 없으면 10분 뒤 → 30분 뒤 → 1시간 뒤 → 그래도 없으면 그날은 끝, 날이 바뀌면 다시.
            // (새 버전이 있으면 그 자리에서 교체하고 다시 켜지므로 처음부터 다시 시작됨. 수동 확인은 언제나 가능)
            if !cfg!(debug_assertions) {
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    // 한국 시간 기준 날짜 번호
                    let today = || {
                        std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| (d.as_secs() + 9 * 3600) / 86400)
                            .unwrap_or(0)
                    };
                    loop {
                        let day = today();
                        for wait in [60u64, 600, 1800, 3600] {
                            std::thread::sleep(Duration::from_secs(wait));
                            let _ = run_update(&handle);
                        }
                        while today() == day {
                            std::thread::sleep(Duration::from_secs(300));
                        }
                    }
                });
            }
            Ok(())
        })
        .on_window_event(|_window, _event| {
            #[cfg(target_os = "linux")]
            forward_dropped_file(_window, _event);
        })
        .invoke_handler(tauri::generate_handler![open_settings, open_buddy, close_buddy, quit_app, autostart_get, autostart_set, app_info, check_update, set_hit_region, save_download])
        .build(tauri::generate_context!())
        .expect("CoffeeMate 실행 오류");
    // 맥: Dock에 아이콘을 띄우지 않음 (Windows의 작업 표시줄 숨김과 같은 역할).
    // 켜진 뒤에 바꾸면 잠깐 일반 앱이 되어 Dock의 '최근 사용'에 남으므로 켜지기 전에 정함
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    app.run(|_, _| {});
}
