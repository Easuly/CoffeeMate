// 근무 상태 계산: 출근 전 / 근무 / 점심 / 오후 졸음 / 퇴근 직전 / 퇴근 / 쉬는 날
const toMin = s => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
const fmtLong = sec => {
  let m = Math.ceil(Math.max(0, sec) / 60); const h = Math.floor(m / 60); m %= 60;
  return h && m ? `${h}시간 ${m}분` : h ? `${h}시간` : `${m}분`;
};
const fmtShort = sec => { const m = Math.ceil(Math.max(0, sec) / 60); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`; };

/** 이번 실행 동안만 적용되는 퇴근 시간 조정(분). 저장하지 않음 — 앱을 다시 켜면 0 */
export const todayOffset = cfg => cfg._offset || 0;
/** 오늘 실제 퇴근 시각 "HH:MM" */
export function todayEnd(cfg) {
  const m = ((toMin(cfg.work_end) + todayOffset(cfg)) % 1440 + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}
export const fmtOffset = m => !m ? "" : `${m > 0 ? "+" : "−"}${Math.abs(m) >= 60 ? `${Math.floor(Math.abs(m) / 60)}시간${Math.abs(m) % 60 ? " " + (Math.abs(m) % 60) + "분" : ""}` : Math.abs(m) + "분"}`;

export function workStatus(cfg, now = new Date()) {
  if (!cfg.work_days.includes(now.getDay()))
    return { state: "off", tag: "오늘은 쉬는 날", bubble: "오늘은 쉬는 날!\n푹 쉬어요", progress: null };
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const at = m => new Date(day.getTime() + m * 60000);
  const start = at(toMin(cfg.work_start));
  let end = at(toMin(cfg.work_end) + todayOffset(cfg));
  if (end <= start) end = new Date(end.getTime() + 86400000);
  const l0 = at(toMin(cfg.lunch_start)), l1 = at(toMin(cfg.lunch_end));
  if (now < start) {
    const left = (start - now) / 1000;
    return { state: "before", tag: `출근까지 ${fmtShort(left)}`, bubble: `출근까지 ${fmtLong(left)}`, progress: 0 };
  }
  if (now >= end) return { state: "done", tag: "퇴근 시간!", bubble: "퇴근 시간이에요!\n오늘도 수고했어요", progress: 1 };
  const left = (end - now) / 1000, progress = (now - start) / (end - start);
  const tag = `퇴근까지 ${fmtShort(left)}`;
  if (now >= l0 && now < l1) return { state: "lunch", tag, bubble: `점심시간!\n퇴근까지 ${fmtLong(left)}`, progress };
  if (left <= 600) return { state: "almost", tag, bubble: `퇴근 ${fmtLong(left)} 전!\n슬슬 짐 챙겨요`, progress };
  if (now.getHours() >= 14 && now.getHours() < 16) return { state: "slump", tag, bubble: `퇴근까지 ${fmtLong(left)}`, progress };
  return { state: "work", tag, bubble: `퇴근까지 ${fmtLong(left)}`, progress };
}

export const COMMENTS = {
  computer: ["열일 중…", "타닥타닥", "집중 모드"], coffee: ["커피 수혈 중", "카페인 충전!", "한 모금만…"],
  stretch: ["으아~ 기지개!", "잠깐 스트레칭"], sleepy: ["졸려…", "눈꺼풀이 무거워"],
  lying: ["5분만 누울게…", "체력 충전 중"], idle: ["오늘도 화이팅", "물은 마셨어요?"],
  celebrate: ["퇴근이다!", "오늘도 수고했어요!"],
  wave: ["안녕하세요!", "여기예요~"], think: ["음… 생각 중", "좋은 생각이 날 듯 말 듯"],
  dance: ["룰루랄라~", "기분 좋은 날!"], bow: ["잘 부탁드려요", "감사합니다!"],
};
export const POSE_WEIGHTS = {
  before: { coffee: 50, idle: 30, wave: 12, bow: 8 },
  work: { computer: 44, coffee: 13, idle: 10, stretch: 9, think: 10, sleepy: 7, wave: 2, dance: 2, lying: 3 },
  slump: { computer: 30, sleepy: 24, coffee: 20, stretch: 12, think: 9, lying: 5 },
  almost: { computer: 28, idle: 22, stretch: 30, dance: 20 },
  lunch: { lying: 35, coffee: 30, idle: 20, dance: 15 },
  done: { celebrate: 60, dance: 15, bow: 5, lying: 20 },
  free: { computer: 18, coffee: 16, idle: 16, stretch: 10, think: 10, wave: 8, dance: 8, bow: 4, sleepy: 5, lying: 5 },   // 근무 기능 꺼짐
  off: { lying: 60, idle: 25, coffee: 15 },
};
export function pickPose(state, current) {
  const w = { ...POSE_WEIGHTS[state] };
  if (current in w && Object.keys(w).length > 1) w[current] = Math.max(1, Math.floor(w[current] / 3));
  const total = Object.values(w).reduce((s, v) => s + v, 0);
  let r = Math.random() * total;
  for (const [k, v] of Object.entries(w)) { if ((r -= v) < 0) return k; }
  return "idle";
}
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
