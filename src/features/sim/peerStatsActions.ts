"use server";
/** 결과 시트 동료 통계 (T3.7). 로컬 모드·로그인 전·예시 시나리오(uuid 아님)는 null → 아무것도 보이지 않는다. */
import { peerChoiceStats } from "@/composition.server";
import { parseUuid } from "@/domain/figureReview";
import { peerShareFor } from "@/domain/peerStats";

/** 내 선택을 기록하고(장면마다 첫 선택만) 같은 선택을 한 동료 비율(10% 단위)을 돌려준다 */
export async function choosePeerShare(sceneId: string, choiceId: string): Promise<number | null> {
  if (!peerChoiceStats) return null;
  const scene = parseUuid(sceneId);
  const choice = parseUuid(choiceId);
  if (!scene || !choice) return null;
  try {
    // 통계는 내가 그 장면에 답한 뒤에만 나오므로 기록 다음에 읽는다
    await peerChoiceStats.record(choice);
    return peerShareFor(await peerChoiceStats.read(scene), choice);
  } catch {
    return null;
  }
}
