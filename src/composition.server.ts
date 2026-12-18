/**
 * 서버 전용 조립 지점. 쿠키·세션을 쓰는 구현은 여기서만 고른다.
 * 공개 설정값이 없으면(로컬 모드) null이라 화면은 기존 안내를 보여준다.
 */
import { supabasePublicEnv } from "@/adapters/supabase/env";
import { supabaseAuthReader } from "@/adapters/supabase/auth";
import { supabaseEventStructureReader } from "@/adapters/supabase/eventStructure";
import { supabaseFigureReader } from "@/adapters/supabase/figures";
import { supabaseEventAdmin } from "@/adapters/supabase/eventAdmin";
import { supabaseFigureReview } from "@/adapters/supabase/figureReview";
import { supabaseInviteAdmin } from "@/adapters/supabase/invites";
import { supabaseProvenanceReader } from "@/adapters/supabase/provenance";
import { supabaseProgressStore } from "@/adapters/supabase/progress";
import { supabaseScenarioReview } from "@/adapters/supabase/scenarioReview";
import { supabaseScenarioReader } from "@/adapters/supabase/scenarios";
import { supabaseTeamLeague } from "@/adapters/supabase/teamLeague";
import { supabaseUserRoleAdmin } from "@/adapters/supabase/userRoles";
import { supabaseAiProfileAdmin } from "@/adapters/supabase/aiProfiles";
import { supabaseChunkSearcher, supabaseEventIdByFolder } from "@/adapters/supabase/chunkSearch";
import { supabaseRagCache } from "@/adapters/supabase/ragCache";
import { supabaseRagQuota } from "@/adapters/supabase/ragQuota";
import { readMascotImage } from "@/adapters/supabase/mascot";
import { ragAiEnv } from "@/adapters/llm/env";
import { openAICompatibleGenerator } from "@/adapters/llm/openaiCompatible";
import { openAICompatibleEmbedder } from "@/adapters/embedder/openaiCompatible";
import type { RagDeps } from "@/features/rag/runRag";
import { withEventCorrections, withPublishedScenarios } from "@/adapters/repo/mergedContent";
import { LEARNER_EVENTS_TAG, supabaseEventCorrections } from "@/adapters/supabase/eventCorrections";
import { contentReader } from "@/composition";
import type { ContentReader } from "@/ports/contentRepo";
import type { AuthReader } from "@/ports/auth";
import type { EventIdResolver } from "@/ports/chunkSearch";
import type { RagCache, RagQuota } from "@/ports/ragLimits";
import { supabaseStructureReview } from "@/adapters/supabase/structureReview";
import { supabaseContentEditor } from "@/adapters/supabase/contentEdit";
import type { ContentEditor } from "@/ports/contentEdit";
import type { EventStructureReader } from "@/ports/eventStructure";
import type { StructureReviewAdmin } from "@/ports/structureReview";
import type { EventAdmin } from "@/ports/eventAdmin";
import type { FigureReader } from "@/ports/figureRepo";
import type { FigureReviewAdmin } from "@/ports/figureReview";
import type { InviteAdmin } from "@/ports/invites";
import type { ProvenanceReader } from "@/ports/provenance";
import type { ProgressStore } from "@/ports/progressStore";
import type { ScenarioReviewAdmin } from "@/ports/scenarioReview";
import type { TeamLeague } from "@/ports/teamLeague";
import type { UserRoleAdmin } from "@/ports/userRoles";
import type { AiProfileAdmin } from "@/ports/aiProfiles";
import { vapidEnv } from "@/adapters/push/env";
import { supabaseDailyPushDb, supabaseNotificationSettings } from "@/adapters/supabase/notifications";
import type { DailyPushDeps, NotificationSettingsStore } from "@/ports/notifications";

export const serverMode: "supabase" | "local" = supabasePublicEnv() ? "supabase" : "local";

export const authReader: AuthReader | null = serverMode === "supabase" ? supabaseAuthReader : null;
export const figureReader: FigureReader | null = serverMode === "supabase" ? supabaseFigureReader : null;
/** 사건 상세의 타임라인·원인·조치·교훈 (T3.5). 사람이 게시한 행만 */
export const eventStructureReader: EventStructureReader | null = serverMode === "supabase" ? supabaseEventStructureReader : null;
/** ⓘ 출처 패널 (T3.9). 사람이 게시한 시나리오·구조화의 ai_provenance만. 로컬 모드는 null(예시는 출처 기록 없음) */
export const provenanceReader: ProvenanceReader | null = serverMode === "supabase" ? supabaseProvenanceReader : null;
/** 구조화 내용 검수·게시 (T6.3 일부, 스태프) */
export const structureReview: StructureReviewAdmin | null = serverMode === "supabase" ? supabaseStructureReview : null;
/** 검수 화면 내용 고치기 (T6.3, 스태프, DB 함수 edit_content). 로컬 모드는 null */
export const contentEditor: ContentEditor | null = serverMode === "supabase" ? supabaseContentEditor : null;
export const progressStore: ProgressStore | null = serverMode === "supabase" ? supabaseProgressStore : null;
export const inviteAdmin: InviteAdmin | null = serverMode === "supabase" ? supabaseInviteAdmin : null;
/** 가입한 사용자의 역할 변경 (T6.6, 관리자) */
export const userRoleAdmin: UserRoleAdmin | null = serverMode === "supabase" ? supabaseUserRoleAdmin : null;
/**
 * AI 프로필 관리·연결 테스트 (T6.4, 관리자). 키는 Vault에만, 연결 테스트만 서버 전용 키로 읽는다.
 * 지금은 관리 목록이다: RAG(ragDeps)·파이프라인(pipeline/profiles.json)은 아직 환경변수·파일을 읽는다 (DB 라우팅은 후속).
 */
export const aiProfileAdmin: AiProfileAdmin | null = serverMode === "supabase" ? supabaseAiProfileAdmin : null;
/** 사건 관리: 목록·안전문화·원인유형 태그 보정·상태 (T6.2, 관리자) */
export const eventAdmin: EventAdmin | null = serverMode === "supabase" ? supabaseEventAdmin : null;
export const figureReview: FigureReviewAdmin | null = serverMode === "supabase" ? supabaseFigureReview : null;
export const scenarioReview: ScenarioReviewAdmin | null = serverMode === "supabase" ? supabaseScenarioReview : null;
/** 팀 목표·팀 리그 (T5.6). 로컬 모드는 null → "로그인하면 팀 목표가 보여요" (지어낸 동료 없음) */
export const teamLeague: TeamLeague | null = serverMode === "supabase" ? supabaseTeamLeague : null;

/** 웅찌 이미지 (T10.3, 비공개 버킷 mascot). 로컬 모드는 null → 라우트가 404 (화면은 문구만) */
export const mascotImage: typeof readMascotImage | null = serverMode === "supabase" ? readMascotImage : null;

/**
 * 학습자 콘텐츠: 저장소(사건·예시) + 서버에 사람이 게시한 시나리오. 로컬 모드는 저장소만.
 * Supabase 모드에서는 세션(쿠키)을 읽으므로 Suspense 안에서 쓴다.
 */
export const learnerContent: ContentReader =
  serverMode === "supabase"
    ? withPublishedScenarios(withEventCorrections(contentReader, supabaseEventCorrections), supabaseScenarioReader)
    : contentReader;

/**
 * 학습자 사건 목록·상세 (T3.4·T6.2): 저장소 사건(index.csv) + 관리자 보정(안전문화 결여 상향 여부).
 * 세션 없이 캐시해 읽으므로 정적 셸 안에서 바로 쓴다. 로컬 모드·서버 키 없음은 저장소 값 그대로.
 */
export const learnerEvents: Pick<ContentReader, "listEvents" | "getEvent"> =
  serverMode === "supabase" ? withEventCorrections(contentReader, supabaseEventCorrections) : contentReader;

/** 관리자 사건 보정·상태 변경 뒤 학습자 사건 캐시를 비울 태그 (서버 액션에서 updateTag) */
export const learnerEventsTag = LEARNER_EVENTS_TAG;

/**
 * RAG Q&A (T4.1). 키·답변 모델이 없거나 로컬 모드면 null → 라우트가 "준비되지 않음" 안내(503).
 * 요청마다 환경변수를 읽는다. RAG_FALLBACK_MODEL이 있으면 대체 답변 모델(T4.4). DB AI 프로필(T6.4) 라우팅은 후속.
 */
export function ragDeps(): RagDeps | null {
  const ai = serverMode === "supabase" ? ragAiEnv() : null;
  if (!ai) return null;
  return {
    embedder: openAICompatibleEmbedder({ apiKey: ai.apiKey, model: ai.embeddingModel }),
    searcher: supabaseChunkSearcher,
    generator: openAICompatibleGenerator({ apiKey: ai.apiKey, model: ai.model }),
    fallbackGenerator: ai.fallbackModel ? openAICompatibleGenerator({ apiKey: ai.apiKey, model: ai.fallbackModel }) : null,
  };
}

/** RAG: 앱 사건 id(폴더명) → 사건 DB id (사용자 권한으로). 로컬 모드는 null */
export const ragEventId: EventIdResolver | null = serverMode === "supabase" ? supabaseEventIdByFolder : null;

/** RAG 일일 한도 (T4.4, DB 함수 rag_use). 로컬 모드는 null */
export const ragQuota: RagQuota | null = serverMode === "supabase" ? supabaseRagQuota : null;

/** RAG 답변 캐시 (T4.4). 서버 전용 키 SUPABASE_SERVICE_ROLE_KEY가 없으면 null → 캐시 없이 답한다 */
export function ragCache(): RagCache | null {
  return serverMode === "supabase" ? supabaseRagCache() : null;
}

/** 하루 한 번 알림 설정 (T5.7, 본인 세션). 로컬 모드는 null → "로그인하면 알림을 켤 수 있어요" */
export const notificationSettings: NotificationSettingsStore | null =
  serverMode === "supabase" ? supabaseNotificationSettings : null;

/**
 * 알림 보내기 준비 (T5.7): Supabase 모드 + 서버 전용 키 + VAPID 키 3개가 모두 있을 때만.
 * 하나라도 없으면 null → 설정 화면은 "준비 중", /api/push/send는 아무것도 하지 않는다. 요청마다 환경변수를 읽는다.
 */
function pushReady() {
  if (serverMode !== "supabase") return null;
  const vapid = vapidEnv();
  const db = vapid ? supabaseDailyPushDb() : null;
  return vapid && db ? { vapid, db } : null;
}

/** 브라우저 구독에 쓰는 VAPID 공개 키 (공개값). 준비 안 됐으면 null */
export function pushPublicKey(): string | null {
  return pushReady()?.vapid.publicKey ?? null;
}

/** 보내기 의존성. web-push는 이 라우트에서만 불러온다 (다른 화면 번들에 넣지 않음) */
export async function dailyPushDeps(): Promise<DailyPushDeps | null> {
  const ready = pushReady();
  if (!ready) return null;
  const { webPushSender } = await import("@/adapters/push/webPush");
  return { ...ready.db, send: webPushSender(ready.vapid) };
}
