import { describe, expect, it } from "vitest";
import type { Scenario } from "../scenario";
import {
  SEASON_GOAL,
  bossPool,
  bossRotation,
  bossWeek,
  bossWeeksIn,
  formatOpenDay,
  seasonByNumber,
  seasonCountdown,
  seasonOf,
  seasonProgress,
  weeklyBoss,
} from "./season";

function sc(id: string, eventId = `e-${id}`, extra: Partial<Scenario> = {}): Scenario {
  return {
    id,
    eventId,
    jobMode: "operator",
    title: `시나리오 ${id}`,
    summary: "",
    difficulty: 1,
    status: "published",
    qaStatus: "passed",
    isSample: false,
    reviewedAt: "2026-12-10T00:00:00Z",
    causeChain: [],
    lessons: [],
    scenes: [],
    ...extra,
  };
}

/** 서울 날짜 d에 모은 카드 (서울 정오) */
const card = (d: string) => ({ rarity: "common" as const, acquiredAt: `${d}T03:00:00Z` });

describe("시즌", () => {
  it("시즌 1 · 겨울은 2026-12-01 ~ 2027-02-28, 분기마다 봄·여름·가을·겨울", () => {
    expect(seasonByNumber(1)).toEqual({
      number: 1,
      name: "겨울",
      label: "시즌 1 · 겨울",
      startsOn: "2026-12-01",
      endsOn: "2027-02-28",
    });
    expect(seasonByNumber(2)).toMatchObject({ label: "시즌 2 · 봄", startsOn: "2027-03-01", endsOn: "2027-05-31" });
    expect(seasonByNumber(4)).toMatchObject({ label: "시즌 4 · 가을", startsOn: "2027-09-01", endsOn: "2027-11-30" });
    expect(seasonByNumber(5)).toMatchObject({ label: "시즌 5 · 겨울", startsOn: "2027-12-01", endsOn: "2028-02-29" });
  });

  it("경계: 시작일·종료일은 그 시즌, 시즌 1 전은 null", () => {
    expect(seasonOf("2026-11-30")).toBeNull();
    expect(seasonOf("2026-12-01")?.number).toBe(1);
    expect(seasonOf("2027-02-28")?.number).toBe(1);
    expect(seasonOf("2027-03-01")?.number).toBe(2);
    expect(seasonOf("2028-02-29")?.number).toBe(5);
  });

  it("종료 카운트다운은 D-3부터만", () => {
    const s = seasonByNumber(1);
    expect(seasonCountdown(s, "2027-02-24")).toBeNull();
    expect(seasonCountdown(s, "2027-02-25")).toBe("D-3");
    expect(seasonCountdown(s, "2027-02-27")).toBe("D-1");
    expect(seasonCountdown(s, "2027-02-28")).toBe("D-day");
    expect(seasonCountdown(s, "2026-12-18")).toBeNull();
  });
});

describe("시즌 진행도", () => {
  it("이번 시즌 기간에 모은 카드만 센다 (서울 날짜 기준)", () => {
    const p = seasonProgress({
      today: "2026-12-18",
      collection: {
        old: card("2026-11-20"),
        a: card("2026-12-01"),
        b: card("2026-12-18"),
        // 서울로는 12-01 00:30 → 이번 시즌
        c: { rarity: "common", acquiredAt: "2026-11-30T15:30:00Z" },
      },
      eventIds: ["old", "a", "b", "c", "d"],
    });
    expect(p?.season.label).toBe("시즌 1 · 겨울");
    expect(p?.done).toBe(3);
    // 시즌 시작 때 아직 모으지 않은 사건: a·b·c·d (old는 지난번에 모음)
    expect(p?.goal).toBe(4);
    expect(p?.countdown).toBeNull();
  });

  it("목표는 SEASON_GOAL을 넘지 않고, 모을 사건이 없으면 0", () => {
    const many = Array.from({ length: 40 }, (_, i) => `e${i}`);
    expect(seasonProgress({ today: "2026-12-18", collection: {}, eventIds: many })?.goal).toBe(SEASON_GOAL);
    expect(seasonProgress({ today: "2026-12-18", collection: {}, eventIds: [] })?.goal).toBe(0);
    // 같은 사건 시나리오가 여러 개여도 사건 하나
    expect(seasonProgress({ today: "2026-12-18", collection: {}, eventIds: ["x", "x"] })?.goal).toBe(1);
  });

  it("시즌 1 전은 null", () => {
    expect(seasonProgress({ today: "2026-11-30", collection: {}, eventIds: ["a"] })).toBeNull();
  });
});

describe("보스 주", () => {
  it("월~일 한 주, 목요일에 열린다", () => {
    expect(bossWeek("2026-12-14")).toMatchObject({
      weekStart: "2026-12-14",
      opensOn: "2026-12-17",
      endsOn: "2026-12-20",
      index: 2,
    });
    expect(bossWeek("2026-12-20")?.opensOn).toBe("2026-12-17");
  });

  it("시즌 첫 보스는 시즌 안 첫 목요일, 여는 날이 시즌 1 전이면 없음", () => {
    // 2026-12-01(화) 주의 목요일 12-03이 첫 보스
    expect(bossWeek("2026-11-30")).toMatchObject({ opensOn: "2026-12-03", index: 0 });
    expect(bossWeek("2026-11-29")).toBeNull();
    // 시즌 경계 주: 2027-03-01(월) 주 목요일 03-04 → 시즌 2 첫 보스
    expect(bossWeek("2027-03-01")).toMatchObject({ index: 0 });
    expect(bossWeek("2027-03-01")?.season.number).toBe(2);
    // 2027-02-22 주 목요일 02-25 → 시즌 1 마지막
    expect(bossWeek("2027-02-28")).toMatchObject({ index: bossWeeksIn(seasonByNumber(1)) - 1 });
    expect(bossWeeksIn(seasonByNumber(1))).toBe(13);
  });

  it("날짜 표시", () => {
    expect(formatOpenDay("2026-12-17")).toBe("12월 17일(목)");
  });
});

describe("보스 후보", () => {
  it("서버 모드는 게시 시나리오만, 로컬 모드는 예시", () => {
    const sample = sc("s", "e", { isSample: true, status: "draft", reviewedAt: null });
    const pub = sc("p");
    expect(bossPool([sample, pub], "supabase").map((s) => s.id)).toEqual(["p"]);
    expect(bossPool([sample], "supabase")).toEqual([]);
    expect(bossPool([sample], "local").map((s) => s.id)).toEqual(["s"]);
  });
});

describe("주간 보스", () => {
  const pool = Array.from({ length: 30 }, (_, i) => sc(`s${i}`));

  it("잠금(월~수)과 열림(목~일), 같은 주에는 같은 보스", () => {
    const mon = weeklyBoss({ today: "2026-12-14", pool, collection: {}, completedScenarios: [] });
    const thu = weeklyBoss({ today: "2026-12-17", pool, collection: {}, completedScenarios: [] });
    const sun = weeklyBoss({ today: "2026-12-20", pool, collection: {}, completedScenarios: [] });
    expect(mon?.locked).toBe(true);
    expect(thu?.locked).toBe(false);
    expect(sun?.locked).toBe(false);
    expect(mon?.scenario.id).toBe(thu?.scenario.id);
    expect(sun?.scenario.id).toBe(thu?.scenario.id);
  });

  it("이번 주에 보스를 풀어도 그 주 보스는 바뀌지 않는다", () => {
    const before = weeklyBoss({ today: "2026-12-17", pool, collection: {}, completedScenarios: [] })!;
    const after = weeklyBoss({
      today: "2026-12-18",
      pool,
      collection: { [before.scenario.eventId]: card("2026-12-17") },
      completedScenarios: [before.scenario.id],
    })!;
    expect(after.scenario.id).toBe(before.scenario.id);
    expect(after.completed).toBe(true);
  });

  it("주마다 다른 보스 (후보가 주 수보다 많으면 시즌 안에서 겹치지 않음)", () => {
    const s1 = seasonByNumber(1);
    const ids = new Set<string>();
    for (let k = 0; k < bossWeeksIn(s1); k++) {
      const day = `2026-12-03`;
      const d = new Date(`${day}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 7 * k);
      ids.add(weeklyBoss({ today: d.toISOString().slice(0, 10), pool, collection: {}, completedScenarios: [] })!.scenario.id);
    }
    expect(ids.size).toBe(bossWeeksIn(s1));
  });

  it("놓친 보스는 다음 시즌 맨 앞에 다시 열린다", () => {
    const s1Rotation = bossRotation(seasonByNumber(1), pool, {});
    const s1Bosses = s1Rotation.slice(0, 13);
    // 시즌 1 보스 중 처음 둘만 풀었다 (시즌 1 안에 카드 획득)
    const collection = {
      [s1Bosses[0].eventId]: card("2026-12-05"),
      [s1Bosses[1].eventId]: card("2026-12-12"),
    };
    const s2 = bossRotation(seasonByNumber(2), pool, collection);
    expect(s2.slice(0, 11).map((s) => s.id)).toEqual(s1Bosses.slice(2).map((s) => s.id));
    // 시즌 2 첫 보스 주(2027-03-04 목)의 보스 = 시즌 1에서 놓친 첫 번째
    const boss = weeklyBoss({ today: "2027-03-04", pool, collection, completedScenarios: [] });
    expect(boss?.scenario.id).toBe(s1Bosses[2].id);
    // 이미 모은 사건은 다음 시즌 후보에서 빠진다
    expect(s2.map((s) => s.id)).not.toContain(s1Bosses[0].id);
  });

  it("후보가 주 수보다 적으면 돌아가며 다시, 모두 모았으면 전체에서 다시 풀기", () => {
    const small = [sc("a"), sc("b")];
    const w0 = weeklyBoss({ today: "2026-12-03", pool: small, collection: {}, completedScenarios: [] })!;
    const w2 = weeklyBoss({ today: "2026-12-17", pool: small, collection: {}, completedScenarios: [] })!;
    expect(w2.scenario.id).toBe(w0.scenario.id);
    const all = { "e-a": card("2026-11-01"), "e-b": card("2026-11-01") };
    const replay = weeklyBoss({ today: "2026-12-17", pool: small, collection: all, completedScenarios: ["a", "b"] });
    expect(replay?.completed).toBe(true);
  });

  it("후보가 없거나 시즌 1 전이면 보스 없음", () => {
    expect(weeklyBoss({ today: "2026-12-17", pool: [], collection: {}, completedScenarios: [] })).toBeNull();
    expect(weeklyBoss({ today: "2026-11-26", pool, collection: {}, completedScenarios: [] })).toBeNull();
  });
});
