import { describe, expect, it } from "vitest";
import {
  DISPLAY_NAME_MAX,
  TEAM_GOAL,
  buildRanking,
  formatWeekRange,
  goalMessage,
  goalProgress,
  parseDisplayName,
  teamGoalTarget,
  teamWeek,
  weekFromStart,
  type RankingRow,
} from "./team";

describe("팀 주 (월~일, 서울)", () => {
  it("서울 날짜 기준 월요일~일요일", () => {
    // 2026-12-13(일) 23:59 서울 = 14:59 UTC
    expect(teamWeek(new Date("2026-12-13T14:59:00Z"))).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    // 2026-12-14(월) 00:00 서울 = 15:00 UTC 전날
    expect(teamWeek(new Date("2026-12-13T15:00:00Z"))).toEqual({ start: "2026-12-14", end: "2026-12-20" });
  });
  it("월요일이 아닌 날짜를 줘도 그 주 월요일로 맞춘다", () => {
    expect(weekFromStart("2026-12-10")).toEqual({ start: "2026-12-07", end: "2026-12-13" });
  });
  it("범위 표시: 해가 바뀌는 주도 짧게", () => {
    expect(formatWeekRange(weekFromStart("2026-12-07"))).toBe("12.7 ~ 12.13");
    expect(formatWeekRange(weekFromStart("2026-12-28"))).toBe("12.28 ~ 1.3");
  });
});

describe("팀 목표", () => {
  it("기본값은 팀원 수 × 3, 최소 5", () => {
    expect(teamGoalTarget(0)).toBe(TEAM_GOAL.min);
    expect(teamGoalTarget(1)).toBe(5);
    expect(teamGoalTarget(4)).toBe(12);
    expect(teamGoalTarget(10_000)).toBe(TEAM_GOAL.max);
  });
  it("관리자가 정한 목표가 있으면 그 값", () => {
    expect(teamGoalTarget(4, 20)).toBe(20);
    expect(teamGoalTarget(4, null)).toBe(12);
    expect(teamGoalTarget(4, 0)).toBe(12);
    expect(teamGoalTarget(Number.NaN)).toBe(5);
  });
  it("진행 = 시나리오 + 3분 도전 완주일", () => {
    const p = goalProgress({ scenarios: 3, dailyDays: 4 }, 12);
    expect(p).toEqual({ done: 7, target: 12, remaining: 5, reached: false, percent: 58 });
  });
  it("목표를 넘어도 100%, 남은 횟수 0", () => {
    const p = goalProgress({ scenarios: 10, dailyDays: 5 }, 12);
    expect(p.reached).toBe(true);
    expect(p.percent).toBe(100);
    expect(p.remaining).toBe(0);
  });
  it("깨진 값은 0으로", () => {
    expect(goalProgress({ scenarios: -3, dailyDays: Number.NaN }, 0)).toEqual({
      done: 0,
      target: 1,
      remaining: 1,
      reached: false,
      percent: 0,
    });
  });
  it("문구는 남은 횟수만 말하고 누구도 지목하지 않는다", () => {
    expect(goalMessage(goalProgress({ scenarios: 0, dailyDays: 0 }, 5))).toBe("이번 주 첫 학습으로 팀 목표를 시작해 보세요");
    expect(goalMessage(goalProgress({ scenarios: 2, dailyDays: 1 }, 5))).toBe("팀 목표까지 2회 남았어요");
    expect(goalMessage(goalProgress({ scenarios: 5, dailyDays: 0 }, 5))).toBe("이번 주 팀 목표를 함께 달성했어요");
  });
});

describe("이름 공개한 팀원 순위", () => {
  const row = (displayName: string, weeklyXp: number, isMe = false): RankingRow => ({ displayName, weeklyXp, isMe });

  it("XP 내림차순, 같은 XP는 같은 순위", () => {
    const r = buildRanking([row("나", 70, true), row("가", 120), row("다", 70)], 5);
    expect(r.ranked.map((m) => [m.displayName, m.rank])).toEqual([
      ["가", 1],
      ["나", 2],
      ["다", 2],
    ]);
    expect(r.othersCount).toBe(2);
  });
  it("이번 주 XP가 없으면 이름을 켰어도 목록에 없고 다른 팀원으로 센다", () => {
    const r = buildRanking([row("가", 0), row("나", 30)], 3);
    expect(r.ranked.map((m) => m.displayName)).toEqual(["나"]);
    expect(r.othersCount).toBe(2);
  });
  it("공개한 사람이 없으면 모두 다른 팀원", () => {
    expect(buildRanking([], 4)).toEqual({ ranked: [], othersCount: 4 });
  });
  it("팀원 수보다 행이 많아도 음수가 되지 않는다", () => {
    expect(buildRanking([row("가", 10), row("나", 5)], 1).othersCount).toBe(0);
  });
  it("내 행 표시를 유지한다", () => {
    expect(buildRanking([row("나", 10, true)], 1).ranked[0]).toMatchObject({ isMe: true, rank: 1 });
  });
});

describe("팀에 보일 이름", () => {
  it("공백 정리", () => {
    expect(parseDisplayName("  김  안전  ")).toBe("김 안전");
  });
  it("제어문자·방향 제어 문자 제거", () => {
    expect(parseDisplayName("김\u202e안전\u0007")).toBe("김안전");
  });
  it("빈 값·너무 긴 값·문자열 아님은 거절", () => {
    expect(parseDisplayName("   ")).toBeNull();
    expect(parseDisplayName("가".repeat(DISPLAY_NAME_MAX + 1))).toBeNull();
    expect(parseDisplayName("가".repeat(DISPLAY_NAME_MAX))).toBe("가".repeat(DISPLAY_NAME_MAX));
    expect(parseDisplayName(null)).toBeNull();
  });
});
