//! 자동 업데이트: GitHub Releases에서 이 운영체제용 파일을 받아 지금 앱과 바꿔 끼우고 다시 켬.
//! (설치형이 아닌 파일 하나짜리라 Tauri 기본 업데이터 대신 직접 구현)
//! Windows = CoffeeMate.exe, 리눅스 = AppImage, 맥 = dmg 안의 CoffeeMate.app
use std::{fs, io::Read, path::{Path, PathBuf}, time::Duration};

pub const REPO: &str = "Easuly/CoffeeMate";

#[cfg(windows)]
const ASSET: &str = "CoffeeMate.exe";
#[cfg(target_os = "macos")]
const ASSET: &str = "CoffeeMate-mac.dmg";
#[cfg(all(unix, not(target_os = "macos")))]
const ASSET: &str = "CoffeeMate-linux-x86_64.AppImage";

pub fn current() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

fn parse(v: &str) -> Vec<u64> {
    v.trim_start_matches('v').split('.').map(|x| x.parse().unwrap_or(0)).collect()
}

pub fn is_newer(remote: &str, local: &str) -> bool {
    parse(remote) > parse(local)
}

pub struct Release {
    pub version: String,
    pub url: String,
    /// GitHub가 알려주는 파일 지문(sha256, 16진수). 없을 수도 있음
    pub sha256: Option<String>,
}

/// 새 버전이 있으면 Some, 최신이면 None
pub fn check() -> Result<Option<Release>, String> {
    let body: serde_json::Value = ureq::get(&format!("https://api.github.com/repos/{REPO}/releases/latest"))
        .set("User-Agent", "CoffeeMate-updater")
        .set("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(20))
        .call()
        .map_err(|e| format!("업데이트 확인 실패: {e}"))?
        .into_json()
        .map_err(|e| format!("응답 해석 실패: {e}"))?;
    let tag = body["tag_name"].as_str().ok_or("버전 정보 없음")?.to_string();
    if !is_newer(&tag, current()) {
        return Ok(None);
    }
    // 지금 자리에서 바꿔 끼울 수 없으면 받기 전에 알려줌
    target()?;
    let asset = body["assets"]
        .as_array()
        .and_then(|a| a.iter().find(|x| x["name"] == ASSET))
        .ok_or(format!("릴리스에 {ASSET}가 없어요"))?;
    let url = asset["browser_download_url"].as_str().ok_or("다운로드 주소 없음")?.to_string();
    // 우리 저장소의 릴리스 파일만 받음 (엉뚱한 주소에서 실행 파일을 받지 않게)
    if !url.starts_with(&format!("https://github.com/{REPO}/releases/download/")) {
        return Err("업데이트 주소가 올바르지 않아요".into());
    }
    let sha256 = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).map(|s| s.to_lowercase());
    Ok(Some(Release { version: tag.trim_start_matches('v').to_string(), url, sha256 }))
}

/// 새 파일 내려받아 확인 → 지금 앱과 교체 → 2초 뒤 새 버전 실행 예약 (호출한 쪽에서 바로 종료해야 함)
/// on_progress: 다운로드 진행률(0~100)
pub fn apply(rel: &Release, on_progress: impl Fn(u8)) -> Result<(), String> {
    let target = target()?;
    let resp = ureq::get(&rel.url)
        .set("User-Agent", "CoffeeMate-updater")
        .timeout(Duration::from_secs(300))
        .call()
        .map_err(|e| format!("다운로드 실패: {e}"))?;
    let total: usize = resp.header("Content-Length").and_then(|v| v.parse().ok()).unwrap_or(0);
    let mut reader = resp.into_reader().take(300 * 1024 * 1024);
    let mut bytes = Vec::with_capacity(total.max(1 << 20));
    let mut buf = [0u8; 64 * 1024];
    let mut last = 255u8;
    loop {
        let n = reader.read(&mut buf).map_err(|e| format!("다운로드 실패: {e}"))?;
        if n == 0 {
            break;
        }
        bytes.extend_from_slice(&buf[..n]);
        if total > 0 {
            let pct = ((bytes.len() * 100) / total).min(100) as u8;
            if pct / 5 != last / 5 {
                last = pct;
                on_progress(pct);
            }
        }
    }
    if bytes.len() < 1_000_000 || !looks_right(&bytes) {
        return Err("받은 파일이 올바른 실행 파일이 아니에요".into());
    }
    // 받은 파일이 GitHub에 올라간 것과 똑같은지(깨지거나 바뀌지 않았는지) 지문으로 확인
    if let Some(want) = &rel.sha256 {
        use sha2::{Digest, Sha256};
        let got: String = Sha256::digest(&bytes).iter().map(|b| format!("{b:02x}")).collect();
        if &got != want {
            return Err("받은 파일이 손상됐어요 (지문 불일치)".into());
        }
    }
    install(&target, &bytes)?;
    relaunch(&target)
}

// ───────────── Windows: exe 하나 ─────────────

/// 바꿔 끼울 대상. 사용자가 파일 이름을 바꿔 둬도 그 이름 그대로 교체
#[cfg(windows)]
fn target() -> Result<PathBuf, String> {
    std::env::current_exe().map_err(|e| e.to_string())
}

#[cfg(windows)]
fn side_paths(exe: &Path) -> (PathBuf, PathBuf) {
    let stem = exe.file_stem().and_then(|s| s.to_str()).unwrap_or("CoffeeMate");
    (exe.with_file_name(format!("{stem}.new.exe")), exe.with_file_name(format!("{stem}.old.exe")))
}

/// MZ 헤더
#[cfg(windows)]
fn looks_right(bytes: &[u8]) -> bool {
    bytes.starts_with(b"MZ")
}

#[cfg(windows)]
fn install(exe: &Path, bytes: &[u8]) -> Result<(), String> {
    let (new, old) = side_paths(exe);
    fs::write(&new, bytes).map_err(|e| format!("저장 실패(폴더 쓰기 권한 확인): {e}"))?;
    let _ = fs::remove_file(&old);
    // 실행 중인 exe도 이름 바꾸기는 가능 → 옛 파일을 비키고 새 파일을 그 자리에
    swap(exe, &new, &old)
}

#[cfg(windows)]
fn relaunch(exe: &Path) -> Result<(), String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    // 지금 프로세스가 완전히 끝난 뒤(중복 실행 방지에 안 걸리게) 새 버전 실행
    // 따옴표가 cmd 규칙대로 그대로 가도록 명령줄 전체를 raw_arg로 넘김
    std::process::Command::new("cmd")
        .raw_arg(format!("/C ping -n 3 127.0.0.1 >nul & start \"\" \"{}\" --updated", exe.display()))
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|e| format!("다시 실행 실패: {e}"))?;
    Ok(())
}

// ───────────── 리눅스: AppImage 하나 ─────────────

/// 실행 중인 AppImage 파일. AppImage로 켠 게 아니면(직접 빌드 등) 바꿔 끼우지 않음
#[cfg(all(unix, not(target_os = "macos")))]
fn target() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let (file, mount) = (std::env::var_os("APPIMAGE"), std::env::var_os("APPDIR"));
    // 다른 AppImage 안에서 켜졌을 때 그 프로그램을 덮어쓰지 않게, 정말 우리가 들어 있는 것인지 확인
    match (file, mount) {
        (Some(f), Some(m)) if exe.starts_with(&m) => Ok(f.into()),
        _ => Err("AppImage로 실행했을 때만 업데이트할 수 있어요".into()),
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn side_paths(file: &Path) -> (PathBuf, PathBuf) {
    let name = file.file_name().and_then(|s| s.to_str()).unwrap_or("CoffeeMate.AppImage");
    (file.with_file_name(format!(".{name}.new")), file.with_file_name(format!(".{name}.old")))
}

/// ELF 헤더 + AppImage 표시
#[cfg(all(unix, not(target_os = "macos")))]
fn looks_right(bytes: &[u8]) -> bool {
    bytes.starts_with(b"\x7fELF") && bytes[8..11] == *b"AI\x02"
}

#[cfg(all(unix, not(target_os = "macos")))]
fn install(file: &Path, bytes: &[u8]) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    let (new, old) = side_paths(file);
    fs::write(&new, bytes)
        .and_then(|_| fs::set_permissions(&new, fs::Permissions::from_mode(0o755)))
        .map_err(|e| format!("저장 실패(폴더 쓰기 권한 확인): {e}"))?;
    swap(file, &new, &old)
}

#[cfg(all(unix, not(target_os = "macos")))]
fn relaunch(file: &Path) -> Result<(), String> {
    use std::os::unix::process::CommandExt;
    let mut cmd = std::process::Command::new("sh");
    // 옛 AppImage가 열어 둔 파일을 물려받으면 새 앱이 꺼질 때까지 옛 AppImage가 안 닫힘 → 물려주지 않음
    unsafe {
        cmd.pre_exec(|| {
            for fd in 3..1024 {
                libc::fcntl(fd, libc::F_SETFD, libc::FD_CLOEXEC);
            }
            Ok(())
        });
    }
    cmd.args(["-c", "sleep 2; exec \"$0\" --updated"])
        .arg(file)
        // 옛 AppImage가 풀린 폴더를 가리키는 값이 새 앱에 섞이지 않게
        .env_remove("LD_LIBRARY_PATH")
        .env_remove("APPDIR")
        .env_remove("APPIMAGE")
        .spawn()
        .map_err(|e| format!("다시 실행 실패: {e}"))?;
    Ok(())
}

// ───────────── 맥: CoffeeMate.app 폴더 ─────────────

/// 실행 중인 .app 폴더. 다운로드 폴더나 dmg에서 바로 켜면 맥이 읽기 전용 자리에서 돌려서 바꿀 수 없음
#[cfg(target_os = "macos")]
fn target() -> Result<PathBuf, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let app = exe
        .ancestors()
        .find(|p| p.extension().is_some_and(|x| x == "app"))
        .ok_or("CoffeeMate.app으로 실행했을 때만 업데이트할 수 있어요")?;
    if app.starts_with("/Volumes") || app.components().any(|c| c.as_os_str() == "AppTranslocation") {
        return Err("CoffeeMate를 응용 프로그램 폴더로 옮긴 뒤 다시 켜면 업데이트할 수 있어요".into());
    }
    Ok(app.to_path_buf())
}

#[cfg(target_os = "macos")]
fn side_paths(app: &Path) -> (PathBuf, PathBuf) {
    (app.with_file_name(".CoffeeMate.new.app"), app.with_file_name(".CoffeeMate.old.app"))
}

/// dmg 끝에 붙는 표시(koly)
#[cfg(target_os = "macos")]
fn looks_right(bytes: &[u8]) -> bool {
    bytes.len() > 512 && bytes[bytes.len() - 512..].starts_with(b"koly")
}

#[cfg(target_os = "macos")]
fn install(app: &Path, bytes: &[u8]) -> Result<(), String> {
    let run = |cmd: &str, args: &[&std::ffi::OsStr]| -> Result<(), String> {
        let out = std::process::Command::new(cmd).args(args).output().map_err(|e| format!("{cmd}: {e}"))?;
        if out.status.success() { Ok(()) } else { Err(format!("{cmd}: {}", String::from_utf8_lossy(&out.stderr).trim())) }
    };
    let (new, old) = side_paths(app);
    let tmp = std::env::temp_dir().join(format!("coffeemate-update-{}", std::process::id()));
    let (dmg, mount) = (tmp.join("CoffeeMate.dmg"), tmp.join("mount"));
    let staged = (|| {
        fs::create_dir_all(&mount).and_then(|_| fs::write(&dmg, bytes)).map_err(|e| format!("저장 실패: {e}"))?;
        run("/usr/bin/hdiutil", &["attach".as_ref(), "-nobrowse".as_ref(), "-readonly".as_ref(), "-mountpoint".as_ref(), mount.as_os_str(), dmg.as_os_str()])?;
        let _ = fs::remove_dir_all(&new);
        let copied = run("/usr/bin/ditto", &[mount.join("CoffeeMate.app").as_os_str(), new.as_os_str()]);
        let _ = run("/usr/bin/hdiutil", &["detach".as_ref(), "-force".as_ref(), mount.as_os_str()]);
        copied.map_err(|e| format!("저장 실패(폴더 쓰기 권한 확인): {e}"))
    })();
    let _ = fs::remove_file(&dmg);
    let _ = fs::remove_dir(&mount);
    let _ = fs::remove_dir(&tmp);
    staged?;
    let _ = fs::remove_dir_all(&old);
    swap(app, &new, &old)
}

#[cfg(target_os = "macos")]
fn relaunch(app: &Path) -> Result<(), String> {
    std::process::Command::new("/bin/sh")
        .args(["-c", "sleep 2; exec /usr/bin/open -n \"$0\" --args --updated"])
        .arg(app)
        .spawn()
        .map_err(|e| format!("다시 실행 실패: {e}"))?;
    Ok(())
}

// ───────────── 공통 ─────────────

/// 지금 것을 옆으로 비키고 새것을 그 자리에. 실패하면 원상 복구
fn swap(cur: &Path, new: &Path, old: &Path) -> Result<(), String> {
    fs::rename(cur, old).map_err(|e| format!("교체 실패: {e}"))?;
    if let Err(e) = fs::rename(new, cur) {
        let _ = fs::rename(old, cur);
        return Err(format!("교체 실패: {e}"));
    }
    Ok(())
}

/// 지난 업데이트 때 남은 옛 파일 정리
pub fn cleanup() {
    let Ok(t) = target() else { return };
    let (new, old) = side_paths(&t);
    for p in [new, old] {
        let _ = if p.is_dir() { fs::remove_dir_all(p) } else { fs::remove_file(p) };
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn swap_replaces_and_recovers() {
        let d = std::env::temp_dir().join(format!("cm-swap-{}", std::process::id()));
        fs::create_dir_all(&d).unwrap();
        let (cur, new, old) = (d.join("a"), d.join("a.new"), d.join("a.old"));
        fs::write(&cur, "1").unwrap();
        fs::write(&new, "2").unwrap();
        swap(&cur, &new, &old).unwrap();
        assert_eq!(fs::read_to_string(&cur).unwrap(), "2");
        assert_eq!(fs::read_to_string(&old).unwrap(), "1");
        // 새 파일이 없으면 원래 것이 그대로 남아야 함
        assert!(swap(&cur, &new, &old).is_err());
        assert_eq!(fs::read_to_string(&cur).unwrap(), "2");
        fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn version_compare() {
        assert!(is_newer("v0.3.12", "0.3.9"));
        assert!(is_newer("0.4.0", "0.3.99"));
        assert!(!is_newer("v0.3.5", "0.3.5"));
        assert!(!is_newer("0.3.4", "0.3.10"));
    }
}
