import { describe, expect, it } from "vitest";
import sample from "../../../data/samples/wolseong2-2025-maintenance.json";
import type { Scenario } from "@/domain/scenario";
import { validateScenario } from "@/domain/scenario";
import { bestCount, currentScene, initialSimState, lastChoice, missedSceneIds, simReducer } from "./engine";
import { getContentType } from "../registry";
import "./index";

const scenario = sample as Scenario;

describe("예시 시나리오", () => {
  it("규칙 검사를 통과한다", () => expect(validateScenario(scenario)).toEqual([]));
  it("예시·미검수로 표시돼 있다", () => {
    expect(scenario.isSample).toBe(true);
    expect(scenario.qaStatus).toBe("pending");
  });
});

describe("시뮬레이션 엔진", () => {
  const run = (picks: string[]) => {
    let s = initialSimState;
    for (const id of picks) {
      s = simReducer(scenario, s, { type: "choose", choiceId: id });
      s = simReducer(scenario, s, { type: "next" });
    }
    return s;
  };

  it("선택 → 해설 → 다음 장면", () => {
    const s1 = simReducer(scenario, initialSimState, { type: "choose", choiceId: "s1a" });
    expect(s1.phase).toBe("feedback");
    expect(lastChoice(scenario, s1)?.id).toBe("s1a");
    const s2 = simReducer(scenario, s1, { type: "next" });
    expect(currentScene(scenario, s2)?.id).toBe("s2");
  });
  it("해설 중에는 다시 고를 수 없다", () => {
    const s1 = simReducer(scenario, initialSimState, { type: "choose", choiceId: "s1a" });
    expect(simReducer(scenario, s1, { type: "choose", choiceId: "s1b" })).toBe(s1);
  });
  it("없는 선택지는 무시", () => {
    expect(simReducer(scenario, initialSimState, { type: "choose", choiceId: "x" })).toBe(initialSimState);
  });
  it("마지막 장면 뒤 완료, 점수·놓친 장면 계산", () => {
    const done = run(["s1b", "s2a", "s3b", "s4b"]);
    expect(done.phase).toBe("done");
    expect(bestCount(done)).toBe(3);
    expect(missedSceneIds(done)).toEqual(["s2"]);
  });
});

describe("학습 형식 레지스트리", () => {
  it("simulation이 등록돼 있다", () => {
    expect(getContentType<Scenario>("simulation")?.href(scenario)).toBe(`/sim/${scenario.id}`);
  });
});
