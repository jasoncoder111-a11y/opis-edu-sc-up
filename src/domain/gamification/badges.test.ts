import { describe, expect, it } from "vitest";
import sample from "../../../data/samples/wolseong2-2025-maintenance.json";
import sampleTags from "../../../data/samples/wolseong2-2025-maintenance.cause-tags.json";
import { CAUSE_TAGS, validateScenario, withSceneCauseTags, type Scenario } from "../scenario";
import { BADGES, badgeStatuses, badgeTier, correctScenesByCause, newlyEarnedTiers, type TaggedScenario } from "./badges";

describe("배지 등급", () => {
  it("브론즈 1 · 실버 3 · 골드 5", () => {
    expect(badgeTier(0)).toMatchObject({ tier: null, next: { tier: "bronze" }, toNext: 1 });
    expect(badgeTier(1)).toMatchObject({ tier: { tier: "bronze" }, next: { tier: "silver" }, toNext: 2 });
    expect(badgeTier(2).tier?.tier).toBe("bronze");
    expect(badgeTier(3)).toMatchObject({ tier: { tier: "silver" }, toNext: 2 });
    expect(badgeTier(5)).toMatchObject({ tier: { tier: "gold" }, next: null, toNext: 0 });
    expect(badgeTier(9).tier?.label).toBe("골드");
  });
  it("음수·NaN은 0", () => {
    expect(badgeTier(-1).count).toBe(0);
    expect(badgeTier(Number.NaN).count).toBe(0);
  });
});

describe("원인유형 배지 목록", () => {
  it("PRD F-GAM-02의 5개 유형, 태그는 정해진 값", () => {
    expect(BADGES.map((b) => b.name)).toEqual(["절차 준수", "OE 활용", "비상조치", "확인 수단", "CAP"]);
    for (const b of BADGES) expect(CAUSE_TAGS).toContain(b.causeTag);
    expect(new Set(BADGES.map((b) => b.code)).size).toBe(BADGES.length);
  });
});

const scenario = withSceneCauseTags(sample as Scenario, sampleTags);

describe("예시 시나리오 원인유형 태그 (사이드카)", () => {
  it("모든 장면에 정해진 태그가 붙고 규칙 검사를 통과한다", () => {
    expect(Object.keys(sampleTags).sort()).toEqual(scenario.scenes.map((s) => s.id).sort());
    for (const s of scenario.scenes) expect(s.causeTags?.length).toBeGreaterThan(0);
    expect(validateScenario(scenario)).toEqual([]);
  });
  it("모르는 태그는 버린다", () => {
    const s = withSceneCauseTags(sample as Scenario, { s1: ["확인 수단", "아무거나"] });
    expect(s.scenes[0].causeTags).toEqual(["확인 수단"]);
    expect(s.scenes[1].causeTags).toBeUndefined();
  });
});

describe("배지 진척 계산", () => {
  const id = scenario.id;
  it("완료하지 않은 시나리오는 세지 않는다", () => {
    expect(correctScenesByCause({ completedScenarios: [], missedScenes: [] }, [scenario]).size).toBe(0);
  });
  it("놓친 장면을 빼고 원인유형별로 센다", () => {
    const rec = { completedScenarios: [id], missedScenes: [`${id}:s1`] };
    const byName = Object.fromEntries(badgeStatuses(rec, [scenario]).map((b) => [b.badge.name, b.count]));
    expect(byName).toEqual({ "절차 준수": 1, "OE 활용": 0, "비상조치": 2, "확인 수단": 1, CAP: 0 });
  });
  it("다 짚으면 확인 수단 2, 비상조치 2 → 브론즈", () => {
    const st = badgeStatuses({ completedScenarios: [id], missedScenes: [] }, [scenario]);
    const v = st.find((b) => b.badge.code === "verification")!;
    expect(v.count).toBe(2);
    expect(v.tier?.label).toBe("브론즈");
    expect(st.find((b) => b.badge.code === "cap")!.tier).toBeNull();
  });
});

describe("새로 오른 배지 등급 (획득 토스트)", () => {
  const id = scenario.id;
  const empty = { completedScenarios: [], missedScenes: [] };
  const summary = (xs: ReturnType<typeof newlyEarnedTiers>) => xs.map((e) => `${e.badge.code}:${e.tier.tier}`);

  it("처음 완료하면 짚은 유형마다 브론즈", () => {
    const after = { completedScenarios: [id], missedScenes: [`${id}:s1`] };
    expect(summary(newlyEarnedTiers(empty, after, [scenario]))).toEqual([
      "procedure:bronze",
      "emergency:bronze",
      "verification:bronze",
    ]);
  });

  it("이미 가진 등급은 다시 알리지 않는다", () => {
    const rec = { completedScenarios: [id], missedScenes: [] };
    expect(newlyEarnedTiers(rec, rec, [scenario])).toEqual([]);
  });

  it("다시 풀어 놓친 장면을 짚어도 등급이 그대로면 알리지 않는다", () => {
    const before = { completedScenarios: [id], missedScenes: [`${id}:s1`] };
    const after = { completedScenarios: [id], missedScenes: [] };
    expect(newlyEarnedTiers(before, after, [scenario])).toEqual([]); // 확인 수단 1 → 2 (브론즈 유지)
  });

  it("여러 등급을 한 번에 넘으면 가장 높은 등급 하나만", () => {
    const many: TaggedScenario[] = ["a", "b"].map((sid) => ({
      id: sid,
      scenes: [1, 2, 3].map((n) => ({ id: `s${n}`, causeTags: ["CAP" as const] })),
    }));
    const before = { completedScenarios: ["a"], missedScenes: ["a:s1", "a:s2", "a:s3"] };
    const after = { completedScenarios: ["a", "b"], missedScenes: [] };
    expect(summary(newlyEarnedTiers(before, after, many))).toEqual(["cap:gold"]);
    const fromSilver = { completedScenarios: ["a"], missedScenes: [] };
    expect(summary(newlyEarnedTiers(fromSilver, after, many))).toEqual(["cap:gold"]);
  });
});
