/**
 * 안전문화 판단 성향 (03_PRD F-GAM-08 "판단 성향 리포트"의 첫 형태). 진도 스냅샷에서 계산만 한다.
 * - 축 = 원인유형 태그 (기타 제외), 이름은 배지와 같다.
 * - 값 = 그 태그가 붙은 장면 중 최선 선택을 한 비율. 분모는 완료한 시나리오의 해당 장면 수,
 *   분자는 그중 놓친 장면(missedScenes)이 아닌 장면 수. 배지와 같은 근거를 쓴다.
 * - 푼 장면이 없는 축은 0이 아니라 null("아직 데이터 없음")로 둔다. 0으로 그리면 실패처럼 보인다.
 */
import { BADGES, type LearnerRecord, type TaggedScenario } from "./badges";
import type { CauseTag } from "../scenario";

export interface ProfileAxis {
  causeTag: CauseTag;
  /** 화면용 짧은 이름 (배지 이름과 같다) */
  label: string;
  /** 완료한 시나리오에서 이 유형 장면 수 */
  answered: number;
  /** 그중 최선 선택을 한 장면 수 */
  best: number;
  /** best / answered, 장면이 없으면 null */
  ratio: number | null;
}

export function decisionProfile(rec: LearnerRecord, scenarios: TaggedScenario[]): ProfileAxis[] {
  const done = new Set(rec.completedScenarios);
  const missed = new Set(rec.missedScenes);
  const answered = new Map<CauseTag, number>();
  const best = new Map<CauseTag, number>();
  for (const s of scenarios) {
    if (!done.has(s.id)) continue;
    for (const scene of s.scenes) {
      const hit = !missed.has(`${s.id}:${scene.id}`);
      for (const tag of new Set(scene.causeTags ?? [])) {
        answered.set(tag, (answered.get(tag) ?? 0) + 1);
        if (hit) best.set(tag, (best.get(tag) ?? 0) + 1);
      }
    }
  }
  return BADGES.map(({ causeTag, name }) => {
    const n = answered.get(causeTag) ?? 0;
    const b = best.get(causeTag) ?? 0;
    return { causeTag, label: name, answered: n, best: b, ratio: n > 0 ? b / n : null };
  });
}

export function percent(ratio: number): number {
  return Math.round(ratio * 100);
}

/** 강점(비율 높은 순, 같으면 장면이 많은 쪽, 그다음 축 순서) */
function strongest(axes: ProfileAxis[]): ProfileAxis | undefined {
  return [...axes]
    .filter((a) => a.ratio !== null)
    .sort((a, b) => b.ratio! - a.ratio! || b.answered - a.answered)[0];
}

export interface ProfileSummary {
  strongest: ProfileAxis | null;
  /** 다음에 연습해 볼 축: 데이터가 있고 강점보다 낮은 축 중 가장 낮은 것, 없으면 아직 데이터 없는 첫 축 */
  suggested: ProfileAxis | null;
  /** 화면에 보일 짧은 문장 (긍정 표현, 비난 없음) */
  caption: string;
}

export function profileSummary(axes: ProfileAxis[]): ProfileSummary {
  const top = strongest(axes) ?? null;
  if (!top) {
    return {
      strongest: null,
      suggested: null,
      caption: "시나리오를 풀면 원인유형별 판단 성향이 여기에 그려져요.",
    };
  }
  const lower = axes
    .filter((a) => a.ratio !== null && a !== top && a.ratio < top.ratio!)
    .sort((a, b) => a.ratio! - b.ratio! || b.answered - a.answered)[0];
  const empty = axes.find((a) => a.ratio === null);
  const suggested = lower ?? empty ?? null;
  let caption: string;
  if (top.ratio === 0) {
    caption = "놓친 장면을 다시 풀면 이 그림이 채워져요. 오답·함정 노트에서 시작해 보세요.";
  } else {
    const head = `${top.label} 판단을 가장 잘 짚고 있어요.`;
    caption = lower
      ? `${head} 다음엔 ${lower.label} 장면을 더 연습해 보면 좋아요.`
      : empty
        ? `${head} ${empty.label} 장면도 풀어 보면 성향이 더 또렷해져요.`
        : "모든 유형을 고르게 잘 짚고 있어요. 다시 풀며 감을 지켜요.";
  }
  return { strongest: top, suggested, caption };
}
