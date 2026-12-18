"use server";
/** 결과 시트 동료 통계 (T3.7). 로컬 모드·로그인 전·예시 시나리오(uuid 아님)는 null → 아무것도 보이지 않는다. */
import { peerChoiceStats } from "@/composition.server";
import { parseUuid } from "@/domain/figureReview";
import { peerStatFor, type PeerStat } from "@/domain/peerStats";

/** 내 선택을 기록하고(장면마다 첫 선택만) 같은 선택을 한 동료 비율을 돌려준다 */
export async function choosePeerStat(sceneId: string, choiceId: string): Promise<PeerStat | null> {
  if (!peerChoiceStats) return null;
  const scene = parseUuid(sceneId);
  const choice = parseUuid(choiceId);
  if (!scene || !choice) return null;
  try {
    // 통계는 나를 빼고 세므로 기록과 읽기의 순서는 상관없다
    const [, rows] = await Promise.all([peerChoiceStats.record(choice), peerChoiceStats.read(scene)]);
    return peerStatFor(rows, choice);
  } catch {
    return null;
  }
}
