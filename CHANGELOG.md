# Changelog

## 0.4.x - 2026-12-30

- macOS version: a universal app (Apple silicon and Intel, macOS 12 or later) in `CoffeeMate-mac.dmg`. It stays out of the Dock. It is not notarized by Apple, so the first start needs "Open Anyway" in System Settings.
- Linux version: a single x86_64 AppImage. Only the shape of the character, tag and bubble takes the mouse, everything else passes clicks through, also under XWayland.
- Automatic updates work on all three systems. A release is only published when all three builds and start-up checks succeed.
- On macOS and Linux, exported characters are written to the Downloads folder, and the window position is saved shortly after moving, not only on quit.
- Linux: fixed the character sometimes staying invisible after a start (only the time tag showed). The accelerated 2D canvas of the bundled WebKitGTK conflicted with WebGL, so 2D canvases now run on the CPU there.
- macOS and Linux: the first position is saved too, so the character no longer jumps to the middle of the screen after a restart.

## 0.4.x - 2026-12-27

- Painting over ears and tails works. A tail or ear used to take back its whole color area after every stroke, so other parts painted on top disappeared. What you paint now stays. A roughly painted tail or ear is still filled in once, right after the stroke.
- Attached arms: only the area where the body really continues behind the arm is filled in, with the body outline drawn along its edge. Before, the whole arm shape was filled, so a white strip showed next to the arm when it moved.
- Arms next to a tail: the tail continues behind the arm, the arm keeps its full outline, and the arm is stitched only at the shoulder, so its tip no longer tears.
- Short feet keep their outline in every pose, no longer come loose, and follow the body when it tilts.
- Leg paint above the body's bottom line only goes back to the body where it was body before, so legs can be painted over a tail or ear.

## 0.4.x - 2026-12-26

- Fixed a recognition regression from 0.4.31: recognition ran on an image resampled into the display image's frame, and that tiny resampling difference made eye detection pick eyelid lines on some characters (wrong neck, missing paws). Recognition now runs in its own frame as before and the result is mapped onto the display image.
- Removed the "keep the mouth in the head" neck adjustment (it hid the problem above and pushed the arm search below real paws).
- Blob characters (no arms, inferred arms or very short arms) now express poses with the whole body: tilt, stretch, squash and hops for idle, computer, coffee, stretch, sleepy, celebrate, wave, think and dance.
- Tail: points next to other parts are no longer dragged rigidly, so wagging stretches the seam gently instead of pulling the cheek.
- The status line after loading a picture says how the background was removed (AI, color only, or already transparent), so a silently disabled model is visible.
- Recognition score: added a paw check for the fluffy test character.

## 0.4.x - 2026-12-22 (11)

- The tail no longer comes apart from the character. It was stitched only to the torso, so a tail that also sits next to the head (or an arm or leg) opened a gap there when it wagged or the head moved. It is now stitched to every part it touches and stretches instead.

## 0.4.x - 2026-12-22 (10)

- Short feet: when the leg brush also covers the body's corners or sides, the part above the body's bottom line goes back to the body. Before, the body corner became part of the leg, so the body outline was torn off and the feet came loose when they moved.

## 0.4.x - 2026-12-22 (9)

- Painting short feet with the left/right leg brush no longer makes them look cut off. The leg axis used to run diagonally (from the corner nearest the body center to the farthest corner), so poses that straighten the legs rotated the feet under the body. Short feet (up to 15% of body height) now get an upright axis from top center to bottom center.

## 0.4.x - 2026-12-22 (8)

- Background removal no longer shaves 1 px off the whole outline. Thin whiskers and hair (1-2 px) used to vanish; in a test 11% of whisker pixels survived before, 100% now. Edge pixels are instead un-mixed from the background color (partial transparency, color restored), so no background tint remains.
- Small detached parts near the body (a star, a detached ear) are kept instead of being deleted as specks. Large detached objects the model calls background are still removed.
- Recognition still runs on the old 1 px-eroded mask at identical coordinates, so part recognition is unchanged by the new edges.
- Stub feet: found from the body's bottom line, so feet at the corners of a wide body are painted as whole feet instead of slivers running up the sides. Short feet replace wrongly detected legs when no arms were found.
- Inferred arms and stub feet no longer spread to unpainted areas around the bones.
- Attached-arm search is skipped when no eyes were found (eyes were mistaken for arm lines) and ignores solid blobs.
- Arms placed at eye height are dropped; the neck is kept below the mouth.
- Tests: hole counter for pose renders, thin-part survival test.

## 0.4.x - 2026-12-22 (7)

- Part recognition now looks at the silhouette shape first (distance transform): thin parts sticking out of the body are found regardless of color or outlines.
  - Characters without detected legs get their two bottom bumps as stub feet. Feet are fixed before arms, so arms no longer run down to the feet.
  - Attached arms and stub feet stay exactly as found (unpainted areas no longer turn into arm or leg).
  - "Find ears and tail" also finds ears that have the same color as the head.
- Local pose model: left/right is decided once at the shoulders (hips for legs), so crossed arms no longer get mixed up.
- Background editor: new Smart mode. Roughly circle what to erase or restore and the line snaps to the nearest outline or color edge; a single click toggles one color area.
- Background editor: tall pictures are now fully visible, tools wrap on narrow windows.
- Background removal: line drawings and characters with the same color as the background keep their ears (fixes a 0.4.29 regression).
- Added a recognition score script (labelled points per test image) to catch regressions.

## 0.4.x - 2026-12-22 (6)

- Stronger background removal. A small built-in model (U2-Net-p, 4.5 MB, runs offline) first finds where the character is; edges are then fitted to colors and lines as before.
  - Photos and busy backgrounds are now removed (previously left almost untouched).
  - Objects in the background that do not touch the character (windows, furniture, text) are removed.
  - A character with the same color as the background no longer gets erased through gaps in its outline.
  - Background-colored holes enclosed by the character (between an arm and the body) are removed.
  - Checkerboard "fake transparency" backgrounds are removed.
- If the model cannot run, removal falls back to the color-only method.

## 0.4.x - 2026-12-22 (5)

- No more black wedges or holes when an arm of the same color as the body moves: the body is filled in under such a limb and the limb is attached only at its root joint, so it lifts like a flap.
- One-color characters (fluffy animals): the chin is placed from the eye spacing, attached arms are searched only around the paws (not the feet), and big areas such as an unassigned tail go wholly to the body or the head instead of being split at neck height.
- Pulling cheeks or the belly and the talking mouth now move mesh points instead of rebuilding the image every frame. This removes the heavy lag on click, double click and cheek pulling.
- Background editor: the button is now "Apply" and no longer re-runs recognition. Painted parts, eyes and joints are kept and moved to match the edited picture.

## 0.4.x - 2026-12-22 (4)

- Parts tab tools regrouped: part and zoom on top, brush size, painting options (smart drawing, inside the lines) with a short description each, and undo/repaint buttons.
- Layout follows the window size: the part editor grows and shrinks with the window, the side cards stack in one or two columns without gaps, form fields reflow, and the character tab stacks at narrow widths.

## 0.4.x - 2026-12-22 (3)

- Smart drawing (on by default in the Parts tab): pick a part and draw a rough circle; only the pieces inside it that look like a separate part (color areas mostly enclosed by the circle) are painted. If there is no such piece, the drawn shape is painted as it is. Untick it to paint freely by hand. A hint is highlighted when the Parts tab is first opened and fades when clicked.
- A buddy window reloads when its saved character is overwritten.

## 0.4.x - 2026-12-22 (2)

Recognition
- Arms attached to the body are found from the lines drawn inside the body, and move gently.
- Head and body of the same color (fluffy animals) are split using the eye position instead of treating everything as the head.
- Gradient backgrounds are removed by following smooth color changes from the border.
- Tail and ears follow whole color areas, so a roughly painted or partly detected tail no longer tears. Big areas such as the tail are no longer pulled into a nearby arm.
- Brush option "inside the lines" (on by default): a stroke stays inside the color area where it started.
- After importing an image the recognized parts are shown in color, and the Parts tab is highlighted with a hint that fades when clicked.
- Side-facing drawings are reported in the rigging score. The mouth is located and moves while the character speaks.
- Arms hanging along the body now get their shoulder at the top instead of the middle when joints are computed from paint.

App
- Buddies: show up to 4 saved characters at the same time (👯 in the library; right-click a buddy to dismiss it).
- Reminders tab: water, stretching and daily "HH:MM text" reminders. The character hops and shows the bubble even when bubbles are off.
- Four new poses: wave, thinking, dancing, bow.
- Library tidy: only the 5 newest automatic saves are kept. Character files can be dropped onto the image area.
- Update checks: 1 minute after start, then after 10 minutes, 30 minutes and 1 hour; after that no more checks that day. Manual check is always available.
- Background editor: middle-button panning no longer gets taken over by the browser's auto-scroll, and panning can start outside the image.
- "Motion" is now called "Run animation". Drawing continues from a timer if the browser pauses frame callbacks.

## 0.4.x - 2026-12-22

- Background editor: zoom with the mouse wheel (around the cursor) or the −/+/fit buttons, pan with right or middle drag or Space+drag, press 0 to fit. The pen stays the same size on screen, so zooming in gives finer strokes.

## 0.4.x - 2026-12-20

Full review.

- Switching characters can no longer lose one: if the character in use is not in the library, or was edited after it was saved, it is saved automatically ("자동 저장" / "name (수정본)") before the switch. Overwriting a saved character now needs two clicks.
- Switching the character from the right-click menu also updates an open settings window, so edits are never applied to the previous character.
- Graphics memory is released when a character is rebuilt or replaced (painting parts rebuilt the character on every stroke and its textures piled up).
- Character files are checked on import: only embedded PNG images and numeric joints are accepted, so a file from someone else cannot make the app load outside addresses.
- Updater: only downloads from this repository's release address and verifies the SHA-256 that GitHub publishes for the file before replacing the exe.
- With work hours turned off, changing any setting no longer brings back an empty leave-time tag; the Work hours tab shows that the feature is off.

## 0.4.x - 2026-12-18 (14)

- Custom phrases now show up reliably: they are saved while typing (no need to leave the box), applied immediately to the character, and shown on hover together with the remaining time instead of being replaced by the status text. The phrase is chosen once per pose so it no longer flickers on every hover.
- New "Use work hours" switch at the top of the Work hours tab. When off, everything work-related is turned off: no leave-time tag, no remaining time in the bubble, no leave-time pose or time controls. The character just hangs out with a relaxed pose mix.

## 0.4.x - 2026-12-18 (13)

- Character library: save the current character with a name, switch between saved characters with one click (also from the right-click menu), rename, overwrite, delete, and export or import a character as a .coffeemate file to move it to another PC.
- Character size: Ctrl + mouse wheel over the character, a size submenu in the right-click menu, and a wider slider range (80 to 400).
- Leave-time tag: can be turned off from the right-click menu and from the Work hours tab as well as the Display tab.
- No more clipping: every pose is scaled and re-centered so the whole character, its idle motion, jumps and the sleeping Z's stay inside the window (wide characters with big tails and lying poses included).

## 0.4.x - 2026-12-18 (12)

- Fixed characters with a body being treated as face-only (for example a fluffy animal whose fur is one color from head to feet), which added a second body. A drawing now counts as face-only only when the eyes sit around the middle of the silhouette and the bottom does not split into two feet. "Add a body" is offered only for face-only drawings.
- The added body uses the darkest outline pixels for its line color and a softer, flatter shadow under the head.
- New "Show leave time" switch in the Display tab hides the countdown tag (and its time controls).

## 0.4.x - 2026-12-18 (11)

- "Add a body" now builds the body out of the character itself: the fill is a seamless patch cut from the face (fur, texture), the top-to-bottom shading of the face is repeated on the body, the head casts a soft shadow, and torso, arms and legs share one outline with only small creases at the joints. Proportions follow the head (small round body for big heads).
- The added body comes with an exact part map, so its parts are painted automatically and the joints are computed from them with no recognition error.
- Review fixes: "Find ears and tail" works again on fully painted characters; the mesh renderer recovers when the GPU context is lost (sleep, driver reset) instead of leaving the character invisible; the vertex buffer is reused every frame; joints from painted limbs ignore stray pixels; removed leftover click-assign and joint-drag code.

## 0.4.x - 2026-12-18 (10)

- Local-first: everything works without the internet or an API key. Online AI is now optional.
- "Add a body" (local): for face-only or limbless drawings, CoffeeMate reads the main color, line color and line width of the character and draws a matching torso, arms and legs under the head. In tests a face-only drawing went from 10 to 100 points on the rigging score.
- Face-only drawings are detected from the color areas even when no eyes are found.
- Cheeks and other spots inside the face are no longer mistaken for front paws.

## 0.4.x - 2026-12-18 (9)

- Parts are now edited by painting only. Click-to-assign and joint-point dragging were removed; the whole character starts painted from the automatic recognition, and joints are computed from the painted shapes (where parts touch = joints, farthest point = hands and feet).
- New "Eye" brush: paint the eyes to choose exactly where the character blinks. Detected eyes start pre-painted.
- Every part is stitched to its parent along the whole shared edge, so the character never splits apart; it stretches instead. Lids follow the deformed face.
- Adaptive skeleton: short limbs move as one segment with a smaller swing, long limbs bend at elbows and knees.
- The settings window is now opaque with a drawn background, fixing the area that stayed at the old size after resizing the window.

## 0.4.x - 2026-12-18 (8)

- Finer mesh (about 1,500 points) and three solver iterations per frame for smoother, more shape-preserving bends.
- Soft-body jiggle: every mesh point remembers how far it is from the bone-driven core, and the soft areas (hair tips, cheeks, belly, sleeves) lag behind fast moves and jumps, then spring back.
- Color-region snapping: thin areas lying along an arm or leg bone (sleeves, skin strips) are moved to that limb as a whole, so arms no longer leave their fill behind on the body when raised.
- Paw detection: a matching pair of small round areas on both sides of the body is used as the hands when the current hands are not on them (animals with short front paws).

## 0.4.x - 2026-12-18 (7)

- Engine solver rewritten as a skyline (banded) Cholesky: vertices are ordered top to bottom so each row only stores a narrow band. Solving is about 16x faster (5.4 ms → 0.3 ms per frame) with a fraction of the memory, so the mesh is now finer (about 1,000 points) for smoother bends.
- Follow-through: ears and tail lag behind quick head and body turns, and the character stretches when it jumps and squashes when it lands, keeping its volume.
- Face-guided recognition: when the eyes are found, the neck is moved to the bottom of the face area. This fixes big-headed characters whose neck was detected in the middle of the face.
- "Find ears and tail" button in the Parts tab: splits the drawing into flat color areas separated by outlines, then picks the narrow areas rising above the face as ears and the large area sticking out from the body as a tail. Hair bands and cheeks are ignored.

## 0.4.x - 2026-12-18 (6)

- New mesh deformation engine: the character is covered with a triangle mesh per part, stitched together at the joints, and deformed As-Rigid-As-Possible (ARAP, the approach used by Meta's Animated Drawings) so limbs and the neck bend and stretch smoothly instead of rotating as cut-out pieces. Rendered with WebGL; falls back to the previous renderer when WebGL is unavailable or when "Stretch joints" is turned off in the Parts tab.
- Click-to-assign also takes the anti-aliased edge pixels around an area, so no stray outline is left behind.

## 0.4.x - 2026-12-18 (5)

- Joints stretch instead of splitting: the area around each joint is drawn as a mesh that blends from the parent part to the moving part, and the body is drawn a little further under the head, so no gaps open when the character bends.
- Part painting in the Parts tab: every part (head, body, left/right arm, left/right leg, ear, tail, auto) has a brush and a click-to-assign button. Click-to-assign takes the connected area of similar color, the holes inside it (eyes, cheeks) and its outline. Painting the head moves the neck and head points to match. Brush size, undo (Ctrl+Z) and clear.
- Zoom and pan in the Parts editor: mouse wheel, −/+/fit buttons, right or middle drag or Space+drag to move.
- Ears and tail: assign them in the Parts tab and they sway, twitch and wag.
- Eyes are found automatically and blink, with double blinks; half closed when sleepy, closed when lying down. Blink on/off, lid size and eye positions are editable.
- Touch the character: drag a cheek or the belly to stretch it and it springs back, click to poke it, click the ears, tail or head for a reaction. Can be turned off in the Display tab.
- Fixed the leave-time controls staying open after the mouse left the character (a window drag could swallow the mouse-up).
- The laptop in the computer pose no longer covers the face of big-headed characters.

## 0.4.x - 2026-12-18 (4)

- Speech bubble tab: turn bubbles off, when to show them (always, on hover, on pose change), remaining time on/off, duration, font size, font family, appearance (smooth, fast, slow, pop, none), per-pose lines, live preview.
- The character window reacts only over the character, the countdown tag and the bubble; clicks on empty areas pass through to the windows behind.
- Hovering the countdown tag shows only the leave-time controls (no bubble); an adjusted time is shown in yellow instead of a dot.
- Background touch-up pen: restore wrongly removed areas or erase leftovers, with brush size, undo (Ctrl+Z) and reset, then re-recognize.
- Line drawings: small gaps in outlines are closed before removing the background, so the inside of the drawing is kept.
- Face-only characters move as one head instead of being split at a guessed neck; the suitability check suggests redrawing a body.
- Small images are enlarged before processing so thin lines survive.
- Review fixes: online AI requests time out instead of hanging, windows dragged off a disconnected monitor come back on screen, the canvas follows monitor scaling changes, other windows' changes refresh the settings inputs, in-app messages replace browser alert dialogs, update download failures are shown on the character.

## 0.4.x - 2026-12-18 (3)

- Hover the countdown tag under the character to move the leave time by −1h, −10 min, +10 min or +1h. The change lasts only while the app is running and never changes the saved leave time; the settings window shows it and can reset it.
- Fixed windows overwriting each other's settings: change notices now carry the settings and a timestamp, so a window never reads an older copy.

## 0.4.x - 2026-12-18 (2)

- Dark theme for the settings window, with a dark acrylic backdrop.
- Rig suitability score after importing a character: checks full body, arms away from the body, visible legs, front view and cropping, and lists what to improve.
- "Redraw for rigging": the online image model redraws the same character front-facing in an A-pose on a plain background. The original and the redraw are shown side by side with their scores; you pick which one to use.

## 0.4.x - 2026-12-18

- Fixed the settings window showing the character page on Windows: both windows share one page and pick their screen by window label.
- Fixed the version number stuck at 0.3.0 in release builds (CRLF line endings broke the version step), which could make the app update itself repeatedly. The build now fails if the version is not applied.
- After an update the app waits before checking again.
- Fixed the app freezing when the settings window opens on Windows (the window was created inside a synchronous command, which deadlocks WebView2).
- Windows can no longer be maximized. The settings window resizes between 860×600 and 1280×900.

## 0.4 - 2026-12-18

- Renamed from DeskMate to CoffeeMate (app, window titles, executable, repository).
- Characters and settings are kept: the internal app identifier and storage keys are unchanged.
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
