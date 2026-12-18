/**
 * 장면 원인유형 태그를 이미 있는 자료에서 읽을 때 계산한다 (T5.3, 04_TRD 4절 "장면 원인유형 태그").
 * 콘텐츠 파일·DB 장면 행은 건드리지 않는다.
 *
 * 규칙 (작게, 명시적으로):
 * 1. 장면에 causeTags가 이미 있으면 그대로 둔다 (예시 사이드카 등).
 * 2. 없으면, 그 장면의 **최선 선택지**가 인용한 **조사보고서 쪽**과 같은 쪽을 근거로 둔
 *    그 사건의 (게시된) 원인 행의 cause_tags를 합친다.
 * 3. "기타"는 배지가 없어 뺀다. 남는 태그가 없으면 causeTags를 붙이지 않는다 (배지 진척에 안 셈).
 * 원인 태그 값 = 배지 원인유형 값이라 따로 바꾸는 표가 없다 (badges.ts BADGES).
 */
import { CAUSE_TAGS, isCauseTag, type CauseTag, type Scenario } from "./scenario";

/** 사건 원인 행에서 필요한 것만: 원인유형 태그와 근거 쪽(causes.source_page = 원인의 첫 인용 쪽, 문서 종류는 DB에 없음) */
export interface CauseEvidence {
  tags: readonly string[];
  page: number | null;
}

const BADGE_LESS: CauseTag = "기타";

export function deriveSceneCauseTags(s: Scenario, causes: readonly CauseEvidence[]): Scenario {
  const byPage = new Map<number, Set<CauseTag>>();
  for (const c of causes) {
    if (typeof c.page !== "number") continue;
    const set = byPage.get(c.page) ?? new Set<CauseTag>();
    for (const t of c.tags) if (isCauseTag(t) && t !== BADGE_LESS) set.add(t);
    byPage.set(c.page, set);
  }
  if (byPage.size === 0) return s;
  return {
    ...s,
    scenes: s.scenes.map((scene) => {
      if (scene.causeTags) return scene;
      const tags = new Set<CauseTag>();
      for (const choice of scene.choices) {
        if (!choice.isBest) continue;
        for (const cite of choice.citations) {
          if (cite.document !== "investigation" || typeof cite.page !== "number") continue;
          for (const t of byPage.get(cite.page) ?? []) tags.add(t);
        }
      }
      // 순서는 CAUSE_TAGS 순서로 고정 (같은 자료면 항상 같은 결과)
      return tags.size ? { ...scene, causeTags: CAUSE_TAGS.filter((t) => tags.has(t)) } : scene;
    }),
  };
}
