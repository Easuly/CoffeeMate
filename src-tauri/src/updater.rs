//! 자동 업데이트: GitHub Releases의 최신 CoffeeMate.exe를 받아 실행 파일을 바꿔 끼우고 다시 켬.
//! (설치형이 아닌 exe 하나짜리라 Tauri 기본 업데이터 대신 직접 구현)
use std::{fs, io::Read, path::PathBuf, time::Duration};

pub const REPO: &str = "Easuly/CoffeeMate";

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
    let asset = body["assets"]
        .as_array()
        .and_then(|a| {
            a.iter()
                .find(|x| x["name"] == "CoffeeMate.exe")
                .or_else(|| a.iter().find(|x| x["name"] == "DeskMate.exe"))
        })
        .ok_or("릴리스에 CoffeeMate.exe가 없어요")?;
    let url = asset["browser_download_url"].as_str().ok_or("다운로드 주소 없음")?.to_string();
    // 우리 저장소의 릴리스 파일만 받음 (엉뚱한 주소에서 실행 파일을 받지 않게)
    if !url.starts_with(&format!("https://github.com/{REPO}/releases/download/")) {
        return Err("업데이트 주소가 올바르지 않아요".into());
    }
    let sha256 = asset["digest"].as_str().and_then(|d| d.strip_prefix("sha256:")).map(|s| s.to_lowercase());
    Ok(Some(Release { version: tag.trim_start_matches('v').to_string(), url, sha256 }))
}

fn exe_paths() -> Result<(PathBuf, PathBuf, PathBuf), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = exe.parent().ok_or("실행 폴더를 찾을 수 없어요")?.to_path_buf();
    // 사용자가 파일 이름을 바꿔 둬도 그 이름 그대로 교체
    let stem = exe.file_stem().and_then(|s| s.to_str()).unwrap_or("CoffeeMate").to_string();
    Ok((exe.clone(), dir.join(format!("{stem}.new.exe")), dir.join(format!("{stem}.old.exe"))))
}

/// 지난 업데이트 때 남은 옛 실행 파일 정리
pub fn cleanup() {
    if let Ok((_, new, old)) = exe_paths() {
        let _ = fs::remove_file(old);
        let _ = fs::remove_file(new);
    }
}

/// 새 exe 내려받기 → 현재 exe와 교체 → 2초 뒤 새 버전 실행 예약 (호출한 쪽에서 바로 종료해야 함)
/// on_progress: 다운로드 진행률(0~100)
pub fn apply(rel: &Release, on_progress: impl Fn(u8)) -> Result<(), String> {
    let (exe, new, old) = exe_paths()?;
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
    // 받은 파일이 Windows 실행 파일인지 확인 (MZ 헤더)
    if bytes.len() < 1_000_000 || &bytes[..2] != b"MZ" {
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
    fs::write(&new, &bytes).map_err(|e| format!("저장 실패(폴더 쓰기 권한 확인): {e}"))?;
    let _ = fs::remove_file(&old);
    // 실행 중인 exe도 이름 바꾸기는 가능 → 옛 파일을 비키고 새 파일을 그 자리에
    fs::rename(&exe, &old).map_err(|e| format!("교체 실패: {e}"))?;
    if let Err(e) = fs::rename(&new, &exe) {
        let _ = fs::rename(&old, &exe); // 원상 복구
        return Err(format!("교체 실패: {e}"));
    }
    relaunch(&exe)
}

#[cfg(windows)]
fn relaunch(exe: &PathBuf) -> Result<(), String> {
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

#[cfg(not(windows))]
fn relaunch(exe: &PathBuf) -> Result<(), String> {
    std::process::Command::new("sh")
        .args(["-c", &format!("sleep 2; \"{}\" --updated &", exe.display())])
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn version_compare() {
        assert!(is_newer("v0.3.12", "0.3.9"));
        assert!(is_newer("0.4.0", "0.3.99"));
        assert!(!is_newer("v0.3.5", "0.3.5"));
        assert!(!is_newer("0.3.4", "0.3.10"));
    }
}
