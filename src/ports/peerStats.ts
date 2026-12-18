/** 결과 시트 동료 통계 포트 (T3.7). 권한·최소 표본 검사는 DB(security definer 함수)가 한다. */
import type { ChoicePicks } from "@/domain/peerStats";

export interface PeerChoiceStats {
  /** 내 장면 선택 기록. 장면마다 첫 선택 1건만 남는다(DB). 로그인 전·실패면 false */
  record(choiceId: string): Promise<boolean>;
  /** 장면의 선택지별 동료(나 제외) 첫 선택 수. 동료 5명 미만·로그인 전·실패면 빈 배열 */
  read(sceneId: string): Promise<ChoicePicks[]>;
}
