/**
 * 도감 카드 그림 (절차 생성). 사건 메타데이터만으로 결정적으로 그림 설계값을 만든다.
 * 보고서 그림·외부 이미지는 쓰지 않는다 (그림은 비공개·검수 전). 색 값은 여기 두지 않고
 * 부지 키(site)만 돌려준다 → 실제 색은 app/globals.css `.card-art` 팔레트 한 곳에서 정한다.
 */
import { cardRarity, type OpisEvent } from "./event";

/** 부지(권역)별 팔레트 키. 같은 권역의 신규 부지는 같은 색을 쓴다 */
export type ArtSite = "kori" | "hanbit" | "hanul" | "wolseong" | "other";
/** 가압경수로 / 가압중수로(월성 1~4호기, CANDU) */
export type ArtReactor = "pwr" | "phwr";
export type ArtPattern = "dots" | "lines" | "rings" | "grid";

export interface CardArtSpec {
  /** 사건 id에서 나온 32비트 씨앗 */
  seed: number;
  site: ArtSite;
  reactor: ArtReactor;
  /** 신고리·새울·신한울·신월성처럼 새 부지면 격납건물이 조금 더 높다 */
  newSite: boolean;
  unitNo: number | null;
  /** 쌍둥이 호기 중 이 호기 건물 (홀수 왼쪽, 짝수 오른쪽) */
  twin: 0 | 1;
  year: number;
  /** 하늘 원(해) 가로 위치 0~1: 연도 끝자리로 정해 같은 해 사건끼리 맞춰진다 */
  sunX: number;
  pattern: { kind: ArtPattern; angle: number; step: number };
  /** 바다 물결 위상 0~1 */
  wavePhase: number;
  stackSide: "left" | "right";
  /** 안전문화 결여로 등급 상향 → 하늘색(culture) 띠 */
  cultureBand: boolean;
  /** 희귀 카드 → 은박 같은 그라데이션 */
  foil: boolean;
}

const SITES: readonly { prefix: string; site: ArtSite; newSite: boolean }[] = [
  // 긴 이름을 먼저 본다 (신고리 ⊃ 고리)
  { prefix: "신고리", site: "kori", newSite: true },
  { prefix: "새울", site: "kori", newSite: true },
  { prefix: "고리", site: "kori", newSite: false },
  { prefix: "한빛", site: "hanbit", newSite: false },
  { prefix: "신한울", site: "hanul", newSite: true },
  { prefix: "한울", site: "hanul", newSite: false },
  { prefix: "신월성", site: "wolseong", newSite: true },
  { prefix: "월성", site: "wolseong", newSite: false },
];

export function parseUnit(unit: string): { site: ArtSite; newSite: boolean; unitNo: number | null; reactor: ArtReactor } {
  const name = unit.trim();
  const hit = SITES.find((s) => name.startsWith(s.prefix));
  const m = /(\d+)\s*호기/.exec(name);
  const unitNo = m ? Number(m[1]) : null;
  const site = hit?.site ?? "other";
  const newSite = hit?.newSite ?? false;
  const reactor: ArtReactor = site === "wolseong" && !newSite ? "phwr" : "pwr";
  return { site, newSite, unitNo, reactor };
}

/** FNV-1a 32비트 */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: 씨앗이 같으면 같은 수열 (0 이상 1 미만) */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PATTERNS: readonly ArtPattern[] = ["dots", "lines", "rings", "grid"];
const ANGLES = [0, 15, 30, 45, 60, 75] as const;

export type CardArtInput = Pick<OpisEvent, "id" | "unit" | "eventDate" | "inesGrade" | "safetyCultureUpgrade">;

export function cardArtSpec(e: CardArtInput): CardArtSpec {
  const seed = hashString(e.id);
  const rand = seededRandom(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];
  const { site, newSite, unitNo, reactor } = parseUnit(e.unit);
  const yearNum = Number(e.eventDate.slice(0, 4));
  const year = Number.isFinite(yearNum) ? yearNum : 0;
  return {
    seed,
    site,
    reactor,
    newSite,
    unitNo,
    twin: unitNo !== null && unitNo % 2 === 0 ? 1 : 0,
    year,
    sunX: (((year % 10) + 10) % 10) / 9,
    pattern: { kind: pick(PATTERNS), angle: pick(ANGLES), step: 7 + Math.floor(rand() * 5) },
    wavePhase: Math.round(rand() * 100) / 100,
    stackSide: rand() < 0.5 ? "left" : "right",
    cultureBand: e.safetyCultureUpgrade,
    foil: cardRarity(e) === "rare",
  };
}
