/**
 * 결과 시트 "동료 통계" (T3.7, 03_PRD F-SIM-05, 05_UXUI 5.4 "동료 62%도 A를 골랐어요").
 * DB 함수 scene_choice_stats가 동료(나 제외)의 장면 첫 선택 수만 돌려주고, 여기서 표시 여부·비율을 정한다.
 */

/**
 * 응답한 동료가 이보다 적으면 보이지 않는다 (몇 명 안 될 때 누가 무엇을 골랐는지 짐작되는 것을 막는다).
 * 문서에 최소 표본 수가 없어 5로 정했다. DB 함수(마이그레이션 028)도 같은 값으로 아무 행도 돌려주지 않는다.
 */
export const PEER_STATS_MIN_SAMPLE = 5;

/** 선택지별 동료 선택 수 (DB 함수 한 행) */
export interface ChoicePicks {
  choiceId: string;
  picks: number;
}

export interface PeerStat {
  /** 이 장면에 답한 동료 수 */
  total: number;
  /** 내 선택과 같은 선택을 한 동료 비율 (0~100 정수) */
  pct: number;
}

const count = (n: number) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/**
 * 내가 고른 선택지의 동료 비율. 표본이 모자라거나 선택지가 목록에 없으면 null (아무것도 보이지 않음).
 * 반올림하되 고른 동료가 있으면 0%, 다른 선택이 있으면 100%로 보이지 않게 1~99로 묶는다.
 */
export function peerStatFor(rows: readonly ChoicePicks[], choiceId: string): PeerStat | null {
  const total = rows.reduce((s, r) => s + count(r.picks), 0);
  if (total < PEER_STATS_MIN_SAMPLE) return null;
  const mine = rows.find((r) => r.choiceId === choiceId);
  if (!mine) return null;
  const picks = count(mine.picks);
  const raw = Math.round((100 * picks) / total);
  const pct = picks > 0 && picks < total ? Math.min(99, Math.max(1, raw)) : raw;
  return { total, pct };
}

/** 결과 시트 한 줄 (개인 이름 없음, 비난 없는 문구) */
export function peerStatText(s: PeerStat): string {
  const head = s.pct > 0 ? `동료 ${s.pct}%도 같은 선택을 했어요` : "같은 선택을 한 동료는 아직 없어요";
  return `${head} (동료 ${s.total}명 응답)`;
}
