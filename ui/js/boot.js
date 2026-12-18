// 두 창(캐릭터·설정)이 같은 페이지를 쓰고, 창 이름으로 어떤 화면을 그릴지 정함
let label = window.__TAURI_INTERNALS__?.metadata?.currentWindow?.label;
try { label = label || window.__TAURI__?.window?.getCurrentWindow?.().label; } catch { /* 브라우저 */ }
label = label || (location.pathname.endsWith("settings.html") ? "settings" : "mate");

if (label === "settings") {
  const { SETTINGS_HTML } = await import("./settings-view.js");
  document.getElementById("mateStyle")?.remove();
  const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: "css/settings.css" });
  document.head.appendChild(link);
  await new Promise(r => { link.onload = r; link.onerror = r; });
  document.title = "CoffeeMate 설정";
  document.body.innerHTML = SETTINGS_HTML;
  await import("./settings.js");
} else {
  await import("./mate.js");
}
