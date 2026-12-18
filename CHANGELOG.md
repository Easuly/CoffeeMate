# Changelog

## 0.4 - 2026-12-18

- Renamed from DeskMate to CoffeeMate (app, window titles, executable, repository).
- Characters and settings are kept: the internal app identifier and storage keys are unchanged.
- Releases also ship `DeskMate.exe` (same file) so DeskMate 0.3 clients update themselves to CoffeeMate.
- The updater replaces the running executable under whatever file name it has.

## 0.3.3 - 2026-12-18

- While an update installs, the settings window closes and the character (or the empty white box) keeps a speech bubble saying the update is in progress, with download percentage.

## 0.3.2 - 2026-12-18

- Fixed the app icon not showing on `DeskMate.exe` in File Explorer: small icon sizes are now stored as bitmaps instead of PNG.

## 0.3 - 2026-12-18

- Rebuilt on Tauri 2: Rust window and system layer, HTML/CSS/JS interface. One self-contained `.exe`.
- Transparent always-on-top character window that remembers its position.
- Character recognition pipeline:
  - Background removal with border color clustering, gradient-aware region growing and speck cleanup.
  - Silhouette and color analysis for neck, crotch and arms.
  - Local BlazePose joint detection, chosen per limb against the silhouette result.
  - Joint refinement: snap inside the figure, center on limb cross-sections, fix left/right swaps.
  - Color-aware part splitting so clothing stays with the torso and sleeves follow the arms.
- Live joint animation with eased transitions and seven poses: idle, computer, coffee, stretch, sleepy, lying, celebrate.
- Workday countdown tag with progress bar; lunch, afternoon slump, almost-done and done states.
- Settings window with acrylic backdrop: character import, joint editor, work hours, display options, optional online AI.
- Native right-click menu, autostart option, single instance, self-update from GitHub Releases.

## 0.2 - 2026-12-18

- Python prototype with part recognition and rigged poses.

## 0.1 - 2026-12-18

- Python prototype with template poses.
