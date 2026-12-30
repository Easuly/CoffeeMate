// 임시 점검용 (main에는 넣지 않음)
import { invoke, currentWindow, tauri } from "./store.js";
export const log = [];
export const put = (name) => invoke("save_download", { name, text: log.join("\n") });
addEventListener("error", e => log.push("ERR " + e.message));
addEventListener("unhandledrejection", e => log.push("REJ " + (e.reason?.stack || e.reason)));
