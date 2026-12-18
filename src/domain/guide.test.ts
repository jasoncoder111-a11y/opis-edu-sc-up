import { describe, expect, it } from "vitest";
import {
  checklistDone,
  checklistView,
  emptyGuide,
  firstRunStep,
  markDone,
  markSeen,
  normalizeGuide,
  pickTrialScenario,
  resetGuide,
  tipsToShow,
  type GuideState,
} from "./guide";
import { emptyProgress, isEmptyProgress, normalizeProgress } from "./progress";

const g = (over: Partial<GuideState> = {}): GuideState => ({ ...emptyGuide, ...over });

describe("첫 실행 단계 (09 G1)", () => {
  it("직무 없음 → job, 직무 있음 → trial, 끝냄 → done", () => {
    expect(firstRunStep({ jobMode: null, guide: emptyGuide })).toBe("job");
    expect(firstRunStep({ jobMode: "operator", guide: emptyGuide })).toBe("trial");
    expect(firstRunStep({ jobMode: "operator", guide: g({ firstRunDone: true }) })).toBe("done");
    // 사용법 화면에서 "처음 안내 다시 보기"로 되돌리면 직무가 있어도 다시 흐름을 탄다
    expect(firstRunStep({ jobMode: null, guide: g({ firstRunDone: true }) })).toBe("done");
  });
  it("새 사용자는 첫 실행 전", () => {
    expect(firstRunStep(emptyProgress)).toBe("job");
  });
});

describe("저장값 복원", () => {
  it("저장된 값은 그대로", () => {
    expect(normalizeGuide({ firstRunDone: true }, { jobMode: null, completedCount: 0 })).toEqual(g({ firstRunDone: true }));
    expect(normalizeGuide({ firstRunDone: false }, { jobMode: "other", completedCount: 3 })).toEqual(g());
    expect(
      normalizeGuide({ firstRunDone: true, seen: ["home", "sim"], done: ["askedAi"] }, { jobMode: null, completedCount: 0 }),
    ).toEqual({ firstRunDone: true, seen: ["home", "sim"], done: ["askedAi"] });
  });
  it("모르는 값·중복·깨진 목록은 버린다", () => {
    const r = normalizeGuide({ firstRunDone: true, seen: ["home", "home", "admin", 3], done: "x" }, { jobMode: null, completedCount: 0 });
    expect(r.seen).toEqual(["home"]);
    expect(r.done).toEqual([]);
  });
  it("이 항목이 없는 옛 기록: 직무를 골랐거나 시나리오를 끝낸 사람은 끝낸 것으로 본다", () => {
    expect(normalizeGuide(undefined, { jobMode: "maintenance", completedCount: 0 }).firstRunDone).toBe(true);
    expect(normalizeGuide(undefined, { jobMode: null, completedCount: 1 }).firstRunDone).toBe(true);
    expect(normalizeGuide("x", { jobMode: null, completedCount: 0 }).firstRunDone).toBe(false);
  });
  it("첫 실행만 있던 기록(T9.3)은 본 안내·해 본 동작이 빈 목록", () => {
    expect(normalizeGuide({ firstRunDone: true }, { jobMode: "operator", completedCount: 2 })).toEqual(g({ firstRunDone: true }));
  });
  it("normalizeProgress가 옛 진도에 guide를 채운다", () => {
    expect(normalizeProgress({ jobMode: "operator", xp: 10 }).guide).toEqual(g({ firstRunDone: true }));
    expect(normalizeProgress({}).guide).toEqual(g());
    expect(normalizeProgress({ jobMode: "operator", guide: { firstRunDone: false } }).guide.firstRunDone).toBe(false);
  });
  it("안내 기록만 있어도 빈 기록이 아니다 (로그인할 때 서버로 옮긴다)", () => {
    expect(isEmptyProgress(emptyProgress)).toBe(true);
    expect(isEmptyProgress({ ...emptyProgress, guide: g({ firstRunDone: true }) })).toBe(false);
    expect(isEmptyProgress({ ...emptyProgress, guide: g({ seen: ["home"] }) })).toBe(false);
    expect(isEmptyProgress({ ...emptyProgress, guide: g({ done: ["openedReport"] }) })).toBe(false);
  });
});

describe("본 안내·해 본 동작 기록", () => {
  it("한 번만 남기고, 이미 있으면 같은 값을 돌려준다", () => {
    const a = markSeen(emptyGuide, "home");
    expect(a.seen).toEqual(["home"]);
    expect(markSeen(a, "home")).toBe(a);
    const b = markDone(a, "askedAi");
    expect(b.done).toEqual(["askedAi"]);
    expect(markDone(b, "askedAi")).toBe(b);
    expect(emptyGuide.seen).toEqual([]); // 원본은 그대로
  });
});

describe("화면별 첫 방문 말풍선 고르기 (09 G2)", () => {
  const tips = ["a", "b", "c", "d"];
  it("첫 실행을 끝낸 뒤, 처음 들어간 화면에서만 앞에서부터 최대 3개", () => {
    expect(tipsToShow(g({ firstRunDone: true }), "home", tips)).toEqual(["a", "b", "c"]);
    expect(tipsToShow(g({ firstRunDone: true }), "sim", ["x"])).toEqual(["x"]);
  });
  it("본 화면은 다시 띄우지 않는다 (다른 화면은 그대로)", () => {
    const seen = g({ firstRunDone: true, seen: ["home"] });
    expect(tipsToShow(seen, "home", tips)).toEqual([]);
    expect(tipsToShow(seen, "me", tips)).toHaveLength(3);
  });
  it("첫 실행 전에는 띄우지 않는다 (홈 첫 실행 카드가 안내를 맡는다)", () => {
    expect(tipsToShow(emptyGuide, "home", tips)).toEqual([]);
  });
});

describe("처음 5단계 (09 G3)", () => {
  const base = { jobMode: null, completedScenarios: [] as string[], guide: g({ firstRunDone: true }) };
  it("기록에서 판정: 직무·시나리오 완료, 나머지는 해 본 동작", () => {
    expect(checklistDone(base)).toEqual({ job: false, trial: false, report: false, ask: false, retry: false });
    expect(
      checklistDone({
        jobMode: "operator",
        completedScenarios: ["s1"],
        guide: g({ firstRunDone: true, done: ["openedReport", "retriedNote"] }),
      }),
    ).toEqual({ job: true, trial: true, report: true, ask: false, retry: true });
  });
  it("진행 수와 다음 단계", () => {
    const v = checklistView({ ...base, jobMode: "operator" });
    expect(v).toMatchObject({ kind: "steps", count: 1, next: "trial" });
    // 순서대로 하지 않아도 된다: 다음 단계는 아직 안 한 것 중 첫째
    const w = checklistView({ ...base, jobMode: "operator", guide: g({ firstRunDone: true, done: ["askedAi"] }) });
    expect(w).toMatchObject({ kind: "steps", count: 2, next: "trial" });
  });
  it("다 하면 완료 안내 1회, 닫은 뒤(또는 숨긴 뒤)에는 보이지 않는다", () => {
    const all = {
      jobMode: "maintenance" as const,
      completedScenarios: ["s1"],
      guide: g({ firstRunDone: true, done: ["openedReport", "askedAi", "retriedNote"] }),
    };
    expect(checklistView(all)).toEqual({ kind: "complete" });
    expect(checklistView({ ...all, guide: markSeen(all.guide, "checklist") })).toEqual({ kind: "hidden" });
    expect(checklistView({ ...base, guide: markSeen(base.guide, "checklist") })).toEqual({ kind: "hidden" });
  });
  it("첫 실행 흐름 중에는 홈 첫 실행 카드가 대신 보인다", () => {
    expect(checklistView({ ...base, guide: emptyGuide })).toEqual({ kind: "hidden" });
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

describe("처음 안내 다시 보기 (09 G4, T9.6)", () => {
  const used = {
    ...emptyProgress,
    jobMode: "operator" as const,
    xp: 120,
    completedScenarios: ["s1"],
    collection: { e1: "2026-12-01" },
    notes: [{ id: "n1", scenarioId: "s1", body: "놓친 장면" }],
    guide: { firstRunDone: true, seen: ["home", "event", "sim", "result", "collection", "me", "checklist"], done: ["openedReport", "askedAi", "retriedNote"] },
  } as unknown as typeof emptyProgress;
  const replayed = { ...used, guide: resetGuide() };

  it("첫 실행·본 안내(G2)·5단계 숨김·해 본 동작(G3)을 모두 되돌린다", () => {
    expect(resetGuide()).toEqual(emptyGuide);
    expect(firstRunStep(replayed)).toBe("trial");
  });
  it("학습 기록(XP·완료·도감·노트·직무)은 그대로", () => {
    expect({ ...replayed, guide: null }).toEqual({ ...used, guide: null });
  });
  it("저장했다 다시 읽어도 되돌린 상태가 유지된다 (옛 기록 규칙으로 '끝냄'이 되지 않음)", () => {
    expect(normalizeProgress(JSON.parse(JSON.stringify(replayed))).guide).toEqual(emptyGuide);
  });
  it("첫 실행을 다시 끝내면 말풍선이 화면마다 다시 뜨고, 5단계 카드는 ①② 체크된 채 다시 보인다", () => {
    const after = { ...replayed, guide: { ...replayed.guide, firstRunDone: true } };
    expect(tipsToShow(after.guide, "home", ["a", "b"])).toEqual(["a", "b"]);
    expect(tipsToShow(after.guide, "me", ["a"])).toEqual(["a"]);
    const view = checklistView(after);
    expect(view.kind).toBe("steps");
    if (view.kind === "steps") {
      expect(view.count).toBe(2);
      expect(view.next).toBe("report");
    }
  });
});
