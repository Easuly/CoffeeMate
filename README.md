<p align="center">
  <img src="logo.png" width="148" alt="CoffeeMate">
</p>

<h1 align="center">CoffeeMate</h1>

<p align="center">
  A little character on your desktop that counts down to the end of your workday.
</p>

<p align="center">
  <a href="https://github.com/Easuly/CoffeeMate/releases/latest"><img src="https://img.shields.io/github/v/release/Easuly/CoffeeMate?label=download&color=d8a0f0&style=flat-square" alt="Download"></a>
  <img src="https://img.shields.io/badge/Windows-10%20%2F%2011-2b2f3a?style=flat-square" alt="Windows 10 / 11">
</p>

---

## In short

CoffeeMate sits in a corner of your screen while you work and shows how long until you can go home.

- **Any character**: drop in one image. CoffeeMate finds the head, body, arms and legs and animates that character with its own joints.
- **Quiet motion**: typing, sipping coffee, stretching, dozing off, and a little jump when the day is done. It stays in one place.
- **Local AI**: joint detection runs on your PC. Your picture is only sent out if you add your own API key and use the optional online AI.
- **No installer**: a single `.exe` that updates itself.

**[Download the latest CoffeeMate.exe](https://github.com/Easuly/CoffeeMate/releases/latest)**

---

<!-- whatsnew:start -->
## What's new

### 0.4.x - 2026-12-27

- Paint any part over ears and tails, no more white strips or torn tips on moving arms, and short feet keep their outline.

### 0.4.x - 2026-12-22

- Better recognition (attached arms, one-color animals, gradient backgrounds), buddies, reminders, four new poses, and zoom in the background editor.

### 0.4.x - 2026-12-18 (13)

- Save and switch characters, export them as files, resize with Ctrl + wheel, and poses that never get cut off.

### 0.4.x - 2026-12-18 (11)

- The body added to face-only drawings now uses the character's own texture, shading and outline, so it looks like part of the original drawing.

### 0.4.x - 2026-12-18 (10)

- Works fully offline: face-only drawings get a matching body drawn on this PC, no API key needed.

### 0.4.x - 2026-12-18 (9)

- Paint-only part editing with an eye brush, a character that stretches without splitting, and a skeleton that adapts to simple or full-body characters.

### 0.4.x - 2026-12-18 (8)

- Finer mesh with soft-body jiggle, whole arms that move cleanly, and paw detection for animal characters.

### 0.4.x - 2026-12-18 (7)

- 16x faster engine with a finer mesh, follow-through motion, squash and stretch.
- Better recognition for big-headed characters, and automatic ear and tail detection.

### 0.4.x - 2026-12-18 (6)

- New mesh engine: the whole character bends and stretches like rubber (ARAP), drawn with WebGL.

### 0.4.x - 2026-12-18 (5)

- Joints bend by stretching instead of splitting.
- Paint or click to assign each part (ears and tail too), with zoom in the editor.
- Blinking eyes, and the character reacts when you poke or pull its cheeks, belly, ears or tail.

### 0.4.x - 2026-12-18 (4)

- New speech bubble tab (on/off, timing, font, appearance, your own lines).
- Click-through outside the character; hovering the countdown tag only shows the time controls.
- Background touch-up pen, better line-drawing and face-only handling.

### 0.4.x - 2026-12-18 (3)

- Hover the countdown tag to move the leave time by ±10 minutes or ±1 hour, only while the app is running.

### 0.4.x - 2026-12-18 (2)

- Dark settings window.
- Rig suitability score and one-click "Redraw for rigging" with a side-by-side comparison.

### 0.4.x - 2026-12-18

- Fixed the app freezing when opening settings on Windows.
- Fixed the settings window on Windows and the version number in release builds.
- Windows can no longer be maximized; the settings window has a minimum and maximum size.

### 0.4 - 2026-12-18

- Renamed from DeskMate to CoffeeMate. Your character and settings carry over.

### 0.3.3 - 2026-12-18

- Clear update status: the settings window closes and the character shows "updating" with progress until the new version starts.

### 0.3.2 - 2026-12-18

- Fixed the app icon not showing on `CoffeeMate.exe` in File Explorer.

### 0.3 - 2026-12-18

- First release built with Tauri (Rust window, web UI). Single `.exe`, no installer.
- Character recognition: background removal, silhouette and color analysis, local BlazePose joint detection, joint refinement, color-aware part splitting.
- Live joint animation with seven poses that change with the time of day.
- Joint editor with live part colors and pose preview.
- Acrylic settings window, autostart option, single instance, self-update from GitHub Releases.

Full history: [CHANGELOG.md](CHANGELOG.md)
<!-- whatsnew:end -->

---

## 내려받기

**[CoffeeMate.exe 최신 버전](https://github.com/Easuly/CoffeeMate/releases/latest)** 을 받아 더블클릭하면 됩니다.

- 설치 과정이 없습니다. 파일 하나입니다.
- 켜져 있는 동안 새 버전을 확인하고 스스로 업데이트합니다.
- 처음 실행할 때 Windows가 "PC 보호" 경고를 띄우면 **추가 정보 → 실행**을 누르세요.

## 무엇을 하나요

바탕화면 구석에 캐릭터가 앉아서 퇴근까지 남은 시간을 알려 줍니다.
돌아다니지 않고 한 자리에서 일하는 시늉을 합니다.

## 쓰는 법

1. 처음 켜면 하얀 박스가 뜹니다. **우클릭 → 설정**을 누릅니다.
2. 캐릭터 이미지를 한 장 넣습니다.
3. 출근·퇴근·점심 시간을 정합니다.

## 캐릭터 인식

이미지를 넣으면 다음 순서로 처리합니다.

| 단계 | 하는 일 |
|---|---|
| 배경 지우기 | 단색·그라데이션·두 가지 색 배경을 지우고 자잘한 얼룩을 없앱니다 |
| 실루엣·색 분석 | 목, 가랑이, 팔의 위치를 모양과 색으로 찾습니다 |
| 로컬 AI | 관절을 찾고, 팔다리마다 그림에 더 잘 맞는 결과를 고릅니다 |
| 관절 다듬기 | 관절을 팔다리 중심선에 맞추고 좌우를 정리합니다 |
| 부위 나누기 | 위치와 색을 함께 보고 머리·몸통·팔·다리를 나눕니다 |

어긋난 곳은 설정의 **부위 인식**에서 점을 끌어 고칩니다.
배경이 잘못 지워졌으면 **🖌 배경 다듬기**에서 살리기·지우기 펜으로 고칩니다.

이미지를 넣으면 **리깅 적합도**(전신·팔 간격·다리·정면·잘림)를 점수로 보여 줍니다.
점수가 낮으면 **리깅용으로 다시 그리기**로 같은 캐릭터를 정면·A자 자세로 새로 그리고, 원본과 나란히 비교해서 고릅니다. (온라인 AI 키 필요)

## 포즈

기본 · 컴퓨터 · 커피 · 기지개 · 졸음 · 드러눕기 · 퇴근!

근무 중엔 주로 컴퓨터, 점심엔 커피나 드러눕기, 오후 2~4시엔 졸음이 늘고, 퇴근 시간이 되면 '퇴근!'으로 바뀝니다.

## 조작

| 동작 | 결과 |
|---|---|
| 드래그 | 위치 이동 (위치 기억) · 캐릭터 밖 빈 곳은 클릭이 뒤 창으로 통과 |
| 클릭 | 한마디 |
| 더블클릭 | 포즈 바꾸기 |
| 우클릭 | 설정, 포즈 고르기, 움직임, 위치 잠금, 업데이트 확인, 종료 |
| 퇴근 태그에 마우스 | 퇴근 시간 −1시간 · −10분 · +10분 · +1시간 (켜져 있는 동안만, 기본 퇴근 시간은 그대로) |

## 알아둘 점

- Windows 10 / 11용입니다.
- 정면으로 서 있는 그림일수록 잘 인식합니다.
- 설정과 캐릭터는 `%LOCALAPPDATA%\com.easuly.deskmate\`에 저장됩니다.

## 약관과 개인정보

- [Privacy Policy (개인정보처리방침)](PRIVACY.md)
- [Terms of Use (이용약관)](TERMS.md)
- [문의 · 오류 신고 (Contact)](https://github.com/Easuly/CoffeeMate/issues/new/choose)

<sub>Built with Tauri. Joint detection: Human (MIT) with Google BlazePose models (Apache-2.0).</sub>
