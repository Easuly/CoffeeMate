@echo off
rem Windows PC에서 직접 빌드할 때 (Rust 설치 필요: https://rustup.rs)
cd /d "%~dp0src-tauri"
cargo build --release
copy /y target\release\DeskMate.exe ..\DeskMate.exe
echo.
echo Done: DeskMate.exe
pause
