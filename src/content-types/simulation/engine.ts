/** 시뮬레이션 진행 상태 기계 (순수 함수). 화면은 이 상태만 그린다. */
import type { Choice, Scenario, Scene } from "@/domain/scenario";

export type SimPhase = "question" | "feedback" | "done";

export interface SimAnswer {
  sceneId: string;
  choiceId: string;
  isBest: boolean;
}

export interface SimState {
  sceneIndex: number;
  phase: SimPhase;
  answers: SimAnswer[];
}

export const initialSimState: SimState = { sceneIndex: 0, phase: "question", answers: [] };

export type SimAction = { type: "choose"; choiceId: string } | { type: "next" };

export function simReducer(scenario: Scenario, state: SimState, action: SimAction): SimState {
  const scene = scenario.scenes[state.sceneIndex];
  switch (action.type) {
    case "choose": {
      if (state.phase !== "question" || !scene) return state;
      const choice = scene.choices.find((c) => c.id === action.choiceId);
      if (!choice) return state;
      return {
        ...state,
        phase: "feedback",
        answers: [...state.answers, { sceneId: scene.id, choiceId: choice.id, isBest: choice.isBest }],
      };
    }
    case "next": {
      if (state.phase !== "feedback") return state;
      const last = state.sceneIndex >= scenario.scenes.length - 1;
      return last
        ? { ...state, phase: "done" }
        : { ...state, sceneIndex: state.sceneIndex + 1, phase: "question" };
    }
  }
}

export function currentScene(scenario: Scenario, state: SimState): Scene | undefined {
  return scenario.scenes[state.sceneIndex];
}

export function lastChoice(scenario: Scenario, state: SimState): Choice | undefined {
  const a = state.answers.at(-1);
  if (!a) return undefined;
  return scenario.scenes.find((s) => s.id === a.sceneId)?.choices.find((c) => c.id === a.choiceId);
}

export function bestCount(state: SimState): number {
  return state.answers.filter((a) => a.isBest).length;
}

/** 놓친 장면 = 최선이 아닌 선택을 한 장면 (오답·함정 노트 대상) */
export function missedSceneIds(state: SimState): string[] {
  return state.answers.filter((a) => !a.isBest).map((a) => a.sceneId);
}
