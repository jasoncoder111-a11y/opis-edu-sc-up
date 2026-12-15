/**
 * 조립 지점 (DIP, TRD 14.2). 유스케이스·화면은 포트만 알고, 어떤 구현을 쓸지는 여기서 정한다.
 * 현재는 로컬 모드. Supabase 연결 후 환경변수에 따라 Supabase 어댑터로 바꾼다 (Sprint 1).
 */
import eventsJson from "@/generated/events.json";
import wolseong2 from "../data/samples/wolseong2-2025-maintenance.json";
// 장면별 원인유형 태그 (배지 진척용). 파이프라인이 causeTags를 채우기 전까지 사이드카로 보충한다
import wolseong2CauseTags from "../data/samples/wolseong2-2025-maintenance.cause-tags.json";
import type { OpisEvent } from "@/domain/event";
import { withSceneCauseTags, type Scenario } from "@/domain/scenario";
import { createLocalContentReader } from "@/adapters/repo/localContent";
import type { ContentReader } from "@/ports/contentRepo";
import "@/content-types/simulation";

export const sampleScenarios: Scenario[] = [withSceneCauseTags(wolseong2 as Scenario, wolseong2CauseTags)];

/** 저장소의 사건 전체(게시 여부 무관). 검수 화면 원문 PDF 뷰어·/api/reports가 파일 이름을 찾는 데 쓴다 */
export const repoEvents: OpisEvent[] = eventsJson as OpisEvent[];

export const contentReader: ContentReader = createLocalContentReader(
  repoEvents,
  sampleScenarios,
);
