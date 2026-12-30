// 말풍선 글꼴·나오는 방식 (캐릭터 창과 설정 미리보기가 같이 씀)
import { OS } from "./store.js";
const FONTS = { windows: [
  ["", "기본 (Segoe UI + 맑은 고딕)"],
  ["Malgun Gothic", "맑은 고딕"],
  ["Gulim", "굴림"],
  ["Dotum", "돋움"],
  ["Batang", "바탕"],
  ["Gungsuh", "궁서"],
  ["Segoe UI", "Segoe UI"],
  ["Segoe Print", "Segoe Print (손글씨)"],
  ["Comic Sans MS", "Comic Sans MS"],
], mac: [
  ["", "기본 (애플 SD 고딕)"],
  ["AppleMyungjo", "애플 명조"],
  ["Nanum Gothic", "나눔고딕"],
  ["Nanum Myeongjo", "나눔명조"],
  ["Nanum Pen Script", "나눔손글씨 펜"],
  ["Comic Sans MS", "Comic Sans MS"],
], linux: [
  ["", "기본 (시스템 글꼴)"],
  ["Noto Sans CJK KR", "Noto Sans"],
  ["Noto Serif CJK KR", "Noto Serif"],
  ["NanumGothic", "나눔고딕"],
  ["NanumMyeongjo", "나눔명조"],
  ["Nanum Pen Script", "나눔손글씨 펜"],
] };
export const BUBBLE_FONTS = FONTS[OS];
export const BUBBLE_ANIMS = [
  ["smooth", "부드럽게"],
  ["fast", "빠르게"],
  ["slow", "느리게"],
  ["pop", "통통 튀게"],
  ["none", "그냥 (효과 없음)"],
];
/** 말풍선 요소에 글꼴·크기·나오는 방식 적용 */
export function applyBubbleStyle(el, cfg) {
  const fam = cfg.bubble_family ? `"${cfg.bubble_family}", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif` : "";
  el.style.fontFamily = fam;
  el.style.fontSize = (cfg.bubble_font || 13) + "px";
  for (const [k] of BUBBLE_ANIMS) el.classList.remove("anim-" + k);
  el.classList.add("anim-" + (cfg.bubble_anim || "smooth"));
}
/** 말풍선 공통 CSS (나오는 방식별 전환) */
export const BUBBLE_ANIM_CSS = `
  .anim-smooth { transition: opacity .28s ease, transform .28s cubic-bezier(.2,.8,.2,1) !important; }
  .anim-fast   { transition: opacity .12s ease, transform .12s ease !important; }
  .anim-slow   { transition: opacity .6s ease, transform .6s ease !important; }
  .anim-pop    { transition: opacity .2s ease, transform .38s cubic-bezier(.34,1.7,.5,1) !important; }
  .anim-pop:not(.show) { transform: translateX(-50%) translateY(10px) scale(.6) !important; }
  .anim-none   { transition: none !important; }
`;
