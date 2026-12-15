/**
 * AI 프로필 관리 포트 (T6.4). 실제 권한 검사는 DB가 한다: 표는 관리자 RLS, 키 넣기는 set_ai_profile_key(관리자만),
 * 키 읽기는 ai_profile_key(service_role만). 이 포트 어디에도 키 값을 돌려주는 메서드는 없다.
 */
import type { AiProfile, AiProfileInput } from "@/domain/aiProfile";
import type { ErrorCode } from "@/domain/result";

/** denied: 관리자 아님·로그인 전, notFound: 없는 프로필, keyFailed: 프로필은 저장했지만 키 저장 실패, failed: 그 밖 */
export type AiProfileWriteResult =
  | { ok: true; id: string }
  | { ok: false; reason: "denied" | "notFound" | "keyFailed" | "failed" };

/** 연결 테스트 결과 (키·응답 본문 없음) */
export type ConnectionTestReport =
  | { ok: true; latencyMs: number; model: string }
  | { ok: false; latencyMs: number | null; code: ErrorCode | "no_server_key" | "not_found" | "denied"; message: string };

export interface AiProfileAdmin {
  /** 관리자가 아니거나 로그인 전이면 null */
  load(): Promise<AiProfile[] | null>;
  /** id가 null이면 새로 만든다. apiKey가 null이면 키는 그대로 */
  save(id: string | null, input: AiProfileInput, apiKey: string | null): Promise<AiProfileWriteResult>;
  setEnabled(id: string, enabled: boolean): Promise<AiProfileWriteResult>;
  /** 저장된 키로 짧은 요청 하나 (서버에서만) */
  testConnection(id: string): Promise<ConnectionTestReport>;
}
