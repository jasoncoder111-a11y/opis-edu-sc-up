/**
 * 서버 전용 조립 지점. 쿠키·세션을 쓰는 구현은 여기서만 고른다.
 * 공개 설정값이 없으면(로컬 모드) null이라 화면은 기존 안내를 보여준다.
 */
import { supabasePublicEnv } from "@/adapters/supabase/env";
import { supabaseAuthReader } from "@/adapters/supabase/auth";
import { supabaseEventStructureReader } from "@/adapters/supabase/eventStructure";
import { supabaseFigureReader } from "@/adapters/supabase/figures";
import { supabaseFigureReview } from "@/adapters/supabase/figureReview";
import { supabaseInviteAdmin } from "@/adapters/supabase/invites";
import { supabaseProvenanceReader } from "@/adapters/supabase/provenance";
import { supabaseProgressStore } from "@/adapters/supabase/progress";
import { supabaseScenarioReview } from "@/adapters/supabase/scenarioReview";
import { supabaseScenarioReader } from "@/adapters/supabase/scenarios";
import { supabaseTeamLeague } from "@/adapters/supabase/teamLeague";
import { withPublishedScenarios } from "@/adapters/repo/mergedContent";
import { contentReader } from "@/composition";
import type { ContentReader } from "@/ports/contentRepo";
import type { AuthReader } from "@/ports/auth";
import { supabaseStructureReview } from "@/adapters/supabase/structureReview";
import type { EventStructureReader } from "@/ports/eventStructure";
import type { StructureReviewAdmin } from "@/ports/structureReview";
import type { FigureReader } from "@/ports/figureRepo";
import type { FigureReviewAdmin } from "@/ports/figureReview";
import type { InviteAdmin } from "@/ports/invites";
import type { ProvenanceReader } from "@/ports/provenance";
import type { ProgressStore } from "@/ports/progressStore";
import type { ScenarioReviewAdmin } from "@/ports/scenarioReview";
import type { TeamLeague } from "@/ports/teamLeague";

export const serverMode: "supabase" | "local" = supabasePublicEnv() ? "supabase" : "local";

export const authReader: AuthReader | null = serverMode === "supabase" ? supabaseAuthReader : null;
export const figureReader: FigureReader | null = serverMode === "supabase" ? supabaseFigureReader : null;
/** 사건 상세의 타임라인·원인·조치·교훈 (T3.5). 사람이 게시한 행만 */
export const eventStructureReader: EventStructureReader | null = serverMode === "supabase" ? supabaseEventStructureReader : null;
/** ⓘ 출처 패널 (T3.9). 사람이 게시한 시나리오·구조화의 ai_provenance만. 로컬 모드는 null(예시는 출처 기록 없음) */
export const provenanceReader: ProvenanceReader | null = serverMode === "supabase" ? supabaseProvenanceReader : null;
/** 구조화 내용 검수·게시 (T6.3 일부, 스태프) */
export const structureReview: StructureReviewAdmin | null = serverMode === "supabase" ? supabaseStructureReview : null;
export const progressStore: ProgressStore | null = serverMode === "supabase" ? supabaseProgressStore : null;
export const inviteAdmin: InviteAdmin | null = serverMode === "supabase" ? supabaseInviteAdmin : null;
export const figureReview: FigureReviewAdmin | null = serverMode === "supabase" ? supabaseFigureReview : null;
export const scenarioReview: ScenarioReviewAdmin | null = serverMode === "supabase" ? supabaseScenarioReview : null;
/** 팀 목표·팀 리그 (T5.6). 로컬 모드는 null → "로그인하면 팀 목표가 보여요" (지어낸 동료 없음) */
export const teamLeague: TeamLeague | null = serverMode === "supabase" ? supabaseTeamLeague : null;

/**
 * 학습자 콘텐츠: 저장소(사건·예시) + 서버에 사람이 게시한 시나리오. 로컬 모드는 저장소만.
 * Supabase 모드에서는 세션(쿠키)을 읽으므로 Suspense 안에서 쓴다.
 */
export const learnerContent: ContentReader =
  serverMode === "supabase" ? withPublishedScenarios(contentReader, supabaseScenarioReader) : contentReader;
