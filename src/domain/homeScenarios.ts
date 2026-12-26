/** 홈·사건 상세가 보여 줄 시나리오 고르기 (05_UXUI 5.2·5.6). 순수 함수. */
import type { JobMode, Scenario } from "./scenario";
import { isHumanReviewed } from "./scenario";

/** 홈 카드에 필요한 값만 (장면 본문은 브라우저로 보내지 않는다) */
export interface HomeScenario {
  id: string;
  eventId: string;
  title: string;
  jobMode: JobMode;
  sceneCount: number;
}

export const HOME_CONTINUE_LIMIT = 3;

/** 같은 사건·같은 직무에 게시한 시나리오가 있으면 저장소 예시는 뺀다. 게시한 것이 없으면(로그인 전 포함) 예시를 그대로 둔다. */
export function preferReviewed(scenarios: Scenario[]): Scenario[] {
  const key = (s: Scenario) => `${s.eventId}:${s.jobMode}`;
  const reviewed = new Set(scenarios.filter(isHumanReviewed).map(key));
  return scenarios.filter((s) => !s.isSample || !reviewed.has(key(s)));
}

export function toHomeScenario(s: Scenario): HomeScenario {
  return { id: s.id, eventId: s.eventId, title: s.title, jobMode: s.jobMode, sceneCount: s.scenes.length };
}

/** 오늘의 사건에서 시작할 시나리오: 내 직무 것, 없으면 목록의 첫 번째 */
export function scenarioForEvent(
  scenarios: readonly HomeScenario[],
  eventId: string,
  jobMode: JobMode | null,
): HomeScenario | undefined {
  const own = scenarios.filter((s) => s.eventId === eventId);
  return own.find((s) => s.jobMode === jobMode) ?? own[0];
}

/** 이어하기: 아직 마치지 않은 시나리오를 내 직무 → 장면이 적은 순으로 몇 개만 (체험 시나리오 고르기와 같은 순서) */
export function continueScenarios(
  scenarios: readonly HomeScenario[],
  completed: readonly string[],
  jobMode: JobMode | null,
  limit = HOME_CONTINUE_LIMIT,
): HomeScenario[] {
  const other = (s: HomeScenario) => Number(s.jobMode !== jobMode);
  return scenarios
    .filter((s) => !completed.includes(s.id))
    .sort((a, b) => other(a) - other(b) || a.sceneCount - b.sceneCount)
    .slice(0, limit);
}
