/**
 * 결과 시트 "동료 통계" (T3.7, 03_PRD F-SIM-05, 05_UXUI 5.4 "동료 62%도 A를 골랐어요").
 * 개인 선택을 짐작하지 못하게 집계는 DB 함수 scene_choice_stats(마이그레이션 028)가 모두 한다:
 * 내가 이미 답한 장면에서, 응답한 동료(나 제외)가 5명 이상일 때만, 내 첫 선택과 같은 동료 비율을 10% 단위로 1행.
 * 여기서는 그 값이 내 지금 선택과 맞는지 확인하고 문구만 만든다.
 */

/** 응답한 동료가 이보다 적으면 DB가 아무 행도 돌려주지 않는다 (문서에 값이 없어 5로 정함) */
export const PEER_STATS_MIN_SAMPLE = 5;

/** DB 함수 한 행: 내 첫 선택과 같은 선택을 한 동료 비율 (0·10·…·90·100) */
export interface PeerShare {
  choiceId: string;
  sharePct: number;
}

/**
 * 표시할 비율. 행이 없거나(표본 부족·아직 안 답함), 다시 풀어 지금 고른 선택이 첫 선택과 다르거나,
 * 값이 10% 단위가 아니면 null (아무것도 보이지 않음).
 */
export function peerShareFor(rows: readonly PeerShare[], choiceId: string): number | null {
  const mine = rows.find((r) => r.choiceId === choiceId);
  if (!mine) return null;
  const p = mine.sharePct;
  return Number.isInteger(p) && p >= 0 && p <= 100 && p % 10 === 0 ? p : null;
}

/** 결과 시트 한 줄 (개인 이름·인원 수 없음, 비난 없는 문구) */
export function peerShareText(pct: number): string {
  if (pct <= 0) return "같은 선택을 한 동료는 아직 없어요";
  if (pct >= 100) return "동료 모두 같은 선택을 했어요";
  return `동료 약 ${pct}%도 같은 선택을 했어요`;
}
