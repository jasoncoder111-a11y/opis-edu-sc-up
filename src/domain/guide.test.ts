import { describe, expect, it } from "vitest";
import { emptyGuide, firstRunStep, normalizeGuide, pickTrialScenario } from "./guide";
import { emptyProgress, isEmptyProgress, normalizeProgress } from "./progress";

describe("첫 실행 단계 (09 G1)", () => {
  it("직무 없음 → job, 직무 있음 → trial, 끝냄 → done", () => {
    expect(firstRunStep({ jobMode: null, guide: emptyGuide })).toBe("job");
    expect(firstRunStep({ jobMode: "operator", guide: emptyGuide })).toBe("trial");
    expect(firstRunStep({ jobMode: "operator", guide: { firstRunDone: true } })).toBe("done");
    // 사용법 화면에서 "처음 안내 다시 보기"로 되돌리면 직무가 있어도 다시 흐름을 탄다
    expect(firstRunStep({ jobMode: null, guide: { firstRunDone: true } })).toBe("done");
  });
  it("새 사용자는 첫 실행 전", () => {
    expect(firstRunStep(emptyProgress)).toBe("job");
  });
});

describe("저장값 복원", () => {
  it("저장된 값은 그대로", () => {
    expect(normalizeGuide({ firstRunDone: true }, { jobMode: null, completedCount: 0 })).toEqual({ firstRunDone: true });
    expect(normalizeGuide({ firstRunDone: false }, { jobMode: "other", completedCount: 3 })).toEqual({ firstRunDone: false });
  });
  it("이 항목이 없는 옛 기록: 직무를 골랐거나 시나리오를 끝낸 사람은 끝낸 것으로 본다", () => {
    expect(normalizeGuide(undefined, { jobMode: "maintenance", completedCount: 0 }).firstRunDone).toBe(true);
    expect(normalizeGuide(undefined, { jobMode: null, completedCount: 1 }).firstRunDone).toBe(true);
    expect(normalizeGuide("x", { jobMode: null, completedCount: 0 }).firstRunDone).toBe(false);
  });
  it("normalizeProgress가 옛 진도에 guide를 채운다", () => {
    expect(normalizeProgress({ jobMode: "operator", xp: 10 }).guide).toEqual({ firstRunDone: true });
    expect(normalizeProgress({}).guide).toEqual({ firstRunDone: false });
    expect(normalizeProgress({ jobMode: "operator", guide: { firstRunDone: false } }).guide.firstRunDone).toBe(false);
  });
  it("첫 실행만 끝낸 기록도 빈 기록이 아니다 (로그인할 때 서버로 옮긴다)", () => {
    expect(isEmptyProgress(emptyProgress)).toBe(true);
    expect(isEmptyProgress({ ...emptyProgress, guide: { firstRunDone: true } })).toBe(false);
  });
});

describe("체험 시나리오 고르기", () => {
  const s = (id: string, jobMode: "operator" | "maintenance" | "other", n: number) => ({ id, jobMode, sceneCount: n });
  it("내 직무 시나리오 중 장면이 가장 적은 것", () => {
    const list = [s("a", "operator", 5), s("b", "maintenance", 2), s("c", "operator", 3), s("d", "operator", 3)];
    expect(pickTrialScenario(list, "operator")?.id).toBe("c");
  });
  it("내 직무 시나리오가 없으면 전체에서 장면이 가장 적은 것 (게시 1건뿐이어도 체험할 수 있다)", () => {
    expect(pickTrialScenario([s("only", "maintenance", 4)], "operator")?.id).toBe("only");
    expect(pickTrialScenario([s("a", "maintenance", 4), s("b", "other", 2)], null)?.id).toBe("b");
  });
  it("후보가 없으면 undefined", () => {
    expect(pickTrialScenario([], "operator")).toBeUndefined();
  });
});
