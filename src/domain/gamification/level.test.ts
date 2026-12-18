import { describe, expect, it } from "vitest";
import { LEVELS, levelFor, levelUp } from "./level";
import { XP_RULES, xpForCompletion } from "./xp";

describe("레벨", () => {
  it("0 XP는 견습 1", () => {
    const l = levelFor(0);
    expect(l).toMatchObject({ level: 1, name: "견습 1", nextName: "견습 2", toNext: 80, progress: 0 });
  });
  it("경계값에서 다음 레벨로", () => {
    expect(levelFor(79).name).toBe("견습 1");
    expect(levelFor(80).name).toBe("견습 2");
    expect(levelFor(400).name).toBe("숙련 1");
    expect(levelFor(1300).name).toBe("전문가 1");
  });
  it("다음 레벨까지 남은 XP와 진행률", () => {
    const l = levelFor(110);
    expect(l.floorXp).toBe(80);
    expect(l.nextXp).toBe(200);
    expect(l.toNext).toBe(90);
    expect(l.progress).toBeCloseTo(30 / 120);
  });
  it("마스터는 최고 레벨 (다음 없음, 진행률 1)", () => {
    const l = levelFor(99_999);
    expect(l).toMatchObject({ stage: "마스터", sub: null, name: "마스터", nextXp: null, toNext: 0, progress: 1 });
    expect(l.level).toBe(LEVELS.length);
  });
  it("이상한 값은 0으로", () => {
    expect(levelFor(-5).xp).toBe(0);
    expect(levelFor(Number.NaN).name).toBe("견습 1");
  });
  it("문턱은 커지기만 한다", () => {
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].minXp).toBeGreaterThan(LEVELS[i - 1].minXp);
  });
  it("첫 시나리오 하나면 견습 2, 세 개면 견습 3, 다섯 개면 숙련", () => {
    const one = xpForCompletion({ bestChoices: 2, firstTime: true }); // 최선 4개 중 2개
    expect(levelFor(one).name).toBe("견습 2");
    expect(levelFor(3 * one).stage).toBe("견습");
    expect(levelFor(3 * one).sub).toBe(3);
    expect(levelFor(5 * (XP_RULES.firstCompletion + 3 * XP_RULES.perBestChoice)).stage).toBe("숙련");
  });
});

describe("레벨업 판정", () => {
  it("올랐을 때만 새 레벨을 돌려준다", () => {
    expect(levelUp(70, 90)?.name).toBe("견습 2");
    expect(levelUp(110, 120)).toBeNull();
    expect(levelUp(0, 250)?.name).toBe("견습 3");
    expect(levelUp(300, 200)).toBeNull();
    // 여러 단계를 한 번에 넘으면 가장 높은 레벨 하나만
    expect(levelUp(0, 3100)?.name).toBe("마스터");
    expect(levelUp(3000, 9999)).toBeNull();
  });
});
