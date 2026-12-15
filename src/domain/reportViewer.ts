/**
 * 검수 화면 원문 PDF 뷰어 (T6.3, 05_UXUI 5.9 "좌측 원문 PDF 뷰어"). 순수 함수만.
 * 저장소 data/reports/의 PDF를 같은 출처 주소(/api/reports/<사건 폴더>/<문서>)로 내준다.
 * GitHub 주소는 화면 안(iframe)에 넣을 수 없어(X-Frame-Options: deny) 서버 라우트가 원본(raw)을 받아 그대로 흘려보낸다.
 */
import type { OpisEvent } from "./event";
import type { Citation } from "./scenario";

export type ReportDoc = Citation["document"];
export const REPORT_DOCS: readonly ReportDoc[] = ["investigation", "grade"];
export const REPORT_DOC_LABEL: Record<ReportDoc, string> = { investigation: "조사보고서", grade: "등급평가" };

const FILE_MARK: Record<ReportDoc, string> = { investigation: "조사보고서", grade: "등급평가" };

export function parseReportDoc(raw: unknown): ReportDoc | null {
  return raw === "investigation" || raw === "grade" ? raw : null;
}

/** 사건 파일 목록에서 그 문서 PDF 이름. 없으면 null */
export function reportDocFile(files: readonly string[], doc: ReportDoc): string | null {
  return files.find((f) => f.endsWith(".pdf") && f.includes(FILE_MARK[doc])) ?? null;
}

/** 저장소 안 경로 조각: data/reports/<연도>/<사건 폴더>/<파일> */
export function reportFileSegments(e: Pick<OpisEvent, "id" | "eventDate">, file: string): [string, string, string] {
  return [e.eventDate.slice(0, 4), e.id, file];
}

/**
 * 원문 PDF 원본(raw) 주소의 유일한 정의. 서버 라우트만 쓴다.
 * 04_TRD 계획: 나중에 PDF를 Supabase Storage(비공개 버킷)에 두고 서명 URL로 바꾼다 → 이 상수·reportRawUrl만 바꾸면 된다.
 */
export const REPORTS_RAW_BASE = "https://raw.githubusercontent.com/jasoncoder111-a11y/opis-edu-sc-up/main/data/reports";

/** 저장소 PDF의 원본(raw) 주소: <base>/<연도>/<사건 폴더>/<파일> (조각마다 인코딩) */
export function reportRawUrl(e: Pick<OpisEvent, "id" | "eventDate">, file: string): string {
  return `${REPORTS_RAW_BASE}/${reportFileSegments(e, file).map(encodeURIComponent).join("/")}`;
}

export function reportViewerHref(folder: string, doc: ReportDoc): string {
  return `/api/reports/${encodeURIComponent(folder)}/${doc}`;
}

/** PDF 쪽 이동 (브라우저 내장 뷰어의 #page=N) */
export function withPage(href: string, page?: number | null): string {
  return page && Number.isInteger(page) && page > 0 ? `${href}#page=${page}` : href;
}

export interface ReportLink {
  doc: ReportDoc;
  label: string;
  href: string;
}

/** 검수 화면에서 열 수 있는 원문 PDF (저장소에 있는 것만). 사건 폴더를 모르면 빈 목록 */
export function reportLinks(event: Pick<OpisEvent, "id" | "files"> | undefined): ReportLink[] {
  if (!event) return [];
  return REPORT_DOCS.flatMap((doc) =>
    reportDocFile(event.files, doc) ? [{ doc, label: REPORT_DOC_LABEL[doc], href: reportViewerHref(event.id, doc) }] : [],
  );
}
