import { describe, expect, it } from "vitest";
import { deriveSceneCauseTags, type CauseEvidence } from "./sceneCauseTags";
import type { Choice, Scenario, Scene } from "./scenario";

function choice(id: string, isBest: boolean, citations: Choice["citations"]): Choice {
  return { id, label: id, isBest, outcomeText: "", whyPlausible: "", missedCues: "", correctAction: "", citations };
}

function scene(id: string, choices: Choice[], extra: Partial<Scene> = {}): Scene {
  return { id, seq: 1, clockLabel: "", narrative: "", visibleInfo: [], question: "", choices, ...extra };
}

function scenario(scenes: Scene[]): Scenario {
  return {
    id: "sc", eventId: "ev", jobMode: "operator", title: "", summary: "", difficulty: 1,
    status: "published", qaStatus: "passed", isSample: false, causeChain: [], lessons: [], scenes,
  };
}

const CAUSES: CauseEvidence[] = [
  { tags: ["확인 수단", "기타"], page: 6 },
  { tags: ["절차 준수"], page: 6 },
  { tags: ["CAP"], page: 9 },
  { tags: ["비상조치"], page: null },
  { tags: ["모름"], page: 12 },
];

describe("deriveSceneCauseTags", () => {
  it("최선 선택지가 인용한 조사보고서 쪽의 원인 태그를 붙인다 (기타·모르는 값 제외, 순서 고정)", () => {
    const s = deriveSceneCauseTags(
      scenario([scene("s1", [choice("a", true, [{ document: "investigation", page: 6 }]), choice("b", false, [{ document: "investigation", page: 9 }])])]),
      CAUSES,
    );
    expect(s.scenes[0].causeTags).toEqual(["절차 준수", "확인 수단"]);
  });

  it("최선이 아닌 선택지·등급평가 문서·쪽 없는 인용은 세지 않는다", () => {
    const s = deriveSceneCauseTags(
      scenario([
        scene("s1", [choice("a", true, [{ document: "grade", page: 9 }, { document: "investigation" }]), choice("b", false, [{ document: "investigation", page: 9 }])]),
        scene("s2", [choice("a", true, [{ document: "investigation", page: 12 }])]),
      ]),
      CAUSES,
    );
    expect(s.scenes[0].causeTags).toBeUndefined();
    expect(s.scenes[1].causeTags).toBeUndefined();
  });

  it("이미 있는 장면 태그(예시 사이드카)는 그대로 둔다", () => {
    const s = deriveSceneCauseTags(
      scenario([scene("s1", [choice("a", true, [{ document: "investigation", page: 6 }])], { causeTags: ["비상조치"] })]),
      CAUSES,
    );
    expect(s.scenes[0].causeTags).toEqual(["비상조치"]);
  });

  it("원인 자료가 없으면 시나리오를 그대로 돌려준다", () => {
    const sc = scenario([scene("s1", [choice("a", true, [{ document: "investigation", page: 6 }])])]);
    expect(deriveSceneCauseTags(sc, [])).toBe(sc);
  });

  it("최선 선택지가 여럿이면 모두 합친다", () => {
    const s = deriveSceneCauseTags(
      scenario([scene("s1", [choice("a", true, [{ document: "investigation", page: 9 }]), choice("b", true, [{ document: "investigation", page: 6 }])])]),
      CAUSES,
    );
    expect(s.scenes[0].causeTags).toEqual(["절차 준수", "확인 수단", "CAP"]);
  });
});
