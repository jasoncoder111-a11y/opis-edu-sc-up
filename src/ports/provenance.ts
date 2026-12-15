/** AI 출처 기록 읽기 포트 (04_TRD 2-2, 05_UXUI 7-1 ⓘ 패널). 사람이 게시한 콘텐츠의 출처만 돌려준다. */
import type { Provenance } from "@/domain/provenance";

export interface ProvenanceReader {
  /** 게시된 시나리오의 출처. 로그인 전·읽기 실패·게시 아님·기록 없음이면 null */
  forScenario(scenarioId: string): Promise<Provenance | null>;
  /** 게시 사건의 구조화(타임라인·원인·조치·교훈) 출처. eventId는 사건 폴더 이름. 없으면 null */
  forEventStructure(eventId: string): Promise<Provenance | null>;
}
