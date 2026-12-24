/**
 * 원문 PDF를 어디서 읽을지 (T1.8, 04_TRD 5절 "documents Storage: 게시된 사건만 서명 URL"). 순수 함수만.
 * - 비공개 버킷 `documents`의 객체가 있고 사용자가 그 문서를 볼 수 있으면(게시 사건 또는 스태프) 서버가 만든 짧은 서명 URL.
 * - 그 밖(로컬 모드, 아직 올리지 않은 파일, DB에 없는 사건, 서명 실패)은 지금처럼 공개 저장소 원본(raw) 주소.
 *   올리기 전에도 아무것도 깨지지 않게 하는 임시 대체다. 저장소 원본을 끊을 때 `pickReportSource`의 대체만 바꾼다.
 */
import type { ReportDocument } from "./event";

/** 서명 URL 유효 시간(초). pdf.js가 처음 연 뒤 나머지를 곧바로 받아 오므로 짧게 둔다 */
export const DOCUMENT_URL_TTL_SECONDS = 10 * 60;

/**
 * 버킷 안 객체 이름: `<documents.event_id>/<kind>.pdf`.
 * Storage 키는 한글을 받지 않아 documents.storage_path(저장소 경로)를 그대로 쓰지 못한다 (마이그레이션 029와 같은 규칙).
 */
export function documentObjectKey(eventId: string, kind: ReportDocument): string {
  return `${eventId}/${kind}.pdf`;
}

/** 서버가 서명 URL을 만들어 본 결과 */
export type SignedDocument =
  | { kind: "signed"; url: string }
  /** documents 행은 보이지만 버킷에 파일이 없다(아직 안 올림) */
  | { kind: "missing" }
  /** 로그인 안 함, DB에 없는 사건·문서, 또는 RLS로 보이지 않음(학습자의 미게시 사건) */
  | { kind: "hidden" };

export interface ReportSource {
  url: string;
  from: "storage" | "repo";
}

/** 서명 URL이 있으면 그것, 없으면 저장소 원본 주소 */
export function pickReportSource(signed: SignedDocument | null, repoUrl: string): ReportSource {
  return signed?.kind === "signed" ? { url: signed.url, from: "storage" } : { url: repoUrl, from: "repo" };
}

/** 화면이 `/api/documents/<사건 폴더>/<문서>`에 물어볼 주소 */
export function reportSourceApiHref(folder: string, kind: ReportDocument): string {
  return `/api/documents/${encodeURIComponent(folder)}/${kind}`;
}

/**
 * `/api/documents/...` 응답 본문 → 보기에 넘길 주소. `{ url: "https://…" }`가 아니면 저장소 원본 주소.
 * (응답 실패·형식 오류도 원본으로 열어 보기가 멈추지 않게)
 */
export function reportSrcFromResponse(body: unknown, repoUrl: string): string {
  if (body && typeof body === "object" && "url" in body) {
    const url = (body as { url: unknown }).url;
    if (typeof url === "string" && url.startsWith("https://")) return url;
  }
  return repoUrl;
}
