/**
 * 팀 목표·팀 리그 (T5.6, 03_PRD F-GAM-05·F-GAM-09). 순수 함수만 둔다.
 *
 * 원칙 (안전문화, 경쟁 아님)
 * - 협력형 주간 팀 목표가 먼저다. 팀원 모두의 학습이 팀 합계에 들어간다.
 * - 개인 이름·XP는 본인이 "팀 순위에 내 이름 보이기"를 켠 사람만 보인다 (기본 꺼짐).
 * - 이번 주 XP가 없는 사람은 이름을 켰어도 따로 보이지 않고 "다른 팀원 N명"에 묶인다 (비난·압박 없음).
 *
 * 주 = 월~일, Asia/Seoul. DB(마이그레이션 20261212000013 my_team_week)의 주 계산과 같다.
 * 팀 목표 = 이번 주 학습 횟수 (시나리오 처음 완료 + 3분 도전 완주한 날).
 */
import { addDays, seoulDate, weekStart } from "./daily";

// ── 주 ───────────────────────────────────────────────────────────────

export interface TeamWeekWindow {
  /** 월요일 YYYY-MM-DD */
  start: string;
  /** 일요일 YYYY-MM-DD */
  end: string;
}

/** 월요일 날짜로 그 주 (월~일) */
export function weekFromStart(start: string): TeamWeekWindow {
  const monday = weekStart(start);
  return { start: monday, end: addDays(monday, 6) };
}

/** 주어진 시각이 속한 주 (서울 기준) */
export function teamWeek(now: Date): TeamWeekWindow {
  return weekFromStart(seoulDate(now));
}

/** "12.7 ~ 12.13" (월은 바뀔 때만 다시 쓴다: "12.29 ~ 1.4") */
export function formatWeekRange(w: TeamWeekWindow): string {
  const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
  return `${md(w.start)} ~ ${md(w.end)}`;
}

// ── 팀 목표 ───────────────────────────────────────────────────────────

export const TEAM_GOAL = {
  /** 팀원 1명당 주 3회 (예: 3분 도전 3일) — 하루 3분 기준으로 부담 없는 수준 */
  perMember: 3,
  /** 작은 팀도 목표가 너무 작지 않게 */
  min: 5,
  max: 1000,
} as const;

/** 이번 주 팀 목표 횟수. 관리자가 정한 값(teams.weekly_goal)이 있으면 그 값을 쓴다 */
export function teamGoalTarget(memberCount: number, override?: number | null): number {
  if (typeof override === "number" && Number.isFinite(override) && override >= 1) {
    return Math.min(Math.floor(override), TEAM_GOAL.max);
  }
  const members = Number.isFinite(memberCount) ? Math.max(0, Math.floor(memberCount)) : 0;
  return Math.min(Math.max(members * TEAM_GOAL.perMember, TEAM_GOAL.min), TEAM_GOAL.max);
}

export interface TeamWeekTotals {
  /** 이번 주 처음 완료한 시나리오 수 (팀 합) */
  scenarios: number;
  /** 이번 주 3분 도전을 모두 마친 날 수 (팀 합) */
  dailyDays: number;
}

export interface GoalProgress {
  done: number;
  target: number;
  remaining: number;
  reached: boolean;
  /** 0~100 (목표를 넘어도 100) */
  percent: number;
}

const count = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);

export function goalProgress(totals: TeamWeekTotals, target: number): GoalProgress {
  const done = count(totals.scenarios) + count(totals.dailyDays);
  const t = Math.max(1, count(target));
  return {
    done,
    target: t,
    remaining: Math.max(0, t - done),
    reached: done >= t,
    percent: Math.min(100, Math.round((done / t) * 100)),
  };
}

/** 진행 문구 (남은 횟수만, 누가 안 했는지는 말하지 않는다) */
export function goalMessage(p: GoalProgress): string {
  if (p.reached) return "이번 주 팀 목표를 함께 달성했어요";
  if (p.done === 0) return "이번 주 첫 학습으로 팀 목표를 시작해 보세요";
  return `팀 목표까지 ${p.remaining}회 남았어요`;
}

// ── 이름 공개한 팀원 순위 ──────────────────────────────────────────────

export interface RankingRow {
  displayName: string;
  weeklyXp: number;
  isMe: boolean;
}

export interface RankedMember extends RankingRow {
  /** 같은 XP는 같은 순위 (1, 1, 3) */
  rank: number;
}

export interface TeamRanking {
  ranked: RankedMember[];
  /** 목록에 없는 팀원 수 (이름 비공개 + 이번 주 XP 없음). 합계에는 들어 있다 */
  othersCount: number;
}

/**
 * 이름을 공개한 팀원 행(서버가 이미 공개자만 돌려준다)으로 순위를 만든다.
 * 이번 주 XP가 없는 행은 목록에서 빼서 "다른 팀원"으로 센다.
 */
export function buildRanking(rows: readonly RankingRow[], memberCount: number): TeamRanking {
  const active = rows
    .filter((r) => Number.isFinite(r.weeklyXp) && r.weeklyXp > 0)
    .map((r) => ({ ...r, weeklyXp: Math.floor(r.weeklyXp) }))
    .sort((a, b) => b.weeklyXp - a.weeklyXp || a.displayName.localeCompare(b.displayName, "ko"));
  const ranked: RankedMember[] = [];
  active.forEach((r, i) => {
    const rank = i > 0 && active[i - 1].weeklyXp === r.weeklyXp ? ranked[i - 1].rank : i + 1;
    ranked.push({ ...r, rank });
  });
  return { ranked, othersCount: Math.max(0, count(memberCount) - ranked.length) };
}

// ── 표시 이름 ─────────────────────────────────────────────────────────

export const DISPLAY_NAME_MAX = 20;

// 제어문자·폭 없는 문자·방향 제어 문자 (이름 위장 방지)
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;

/** 팀에 보일 이름: 앞뒤 공백 제거, 연속 공백 1칸, 제어문자 제거, 1~20자. 아니면 null */
export function parseDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
  if (name.length === 0 || [...name].length > DISPLAY_NAME_MAX) return null;
  return name;
}
