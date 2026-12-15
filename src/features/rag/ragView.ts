/**
 * AI 조사관 바텀시트(T4.5, 05_UXUI 5.8)가 `/api/rag` 응답을 화면 모양으로 바꾸는 순수 함수.
 * 출처 칩은 칩의 `eventFolder`로 사건을 찾아 그 사건의 원문 쪽을 연다(보고 있는 사건으로 열지 않는다).
 * 보고 있는 사건과 다른 사건이면 칩에 사건 이름(`eventLabel`)을 함께 보인다 (04_TRD 7절).
 */
import { reportViewerHref, type OpisEvent } from "@/domain/event";
import { sourceFile } from "@/domain/provenance";
import { citationLabel, RAG_UNAVAILABLE_MESSAGE, type RagCitation } from "@/domain/rag";
import type { RagResponseBody } from "./ragRequest";

/** 원문 PDF를 찾는 데 필요한 사건 정보 (폴더명·날짜·파일 목록) */
export type RagEventFiles = Pick<OpisEvent, "id" | "eventDate" | "files">;

/** 사건 목록에서 원문 찾기에 필요한 값만 (클라이언트로 넘길 양을 줄인다) */
export function ragEventFiles(events: readonly RagEventFiles[]): RagEventFiles[] {
  return events.map(({ id, eventDate, files }) => ({ id, eventDate, files }));
}

export interface RagSourceChip {
  key: string;
  /** "조사보고서 7쪽" 또는 다른 사건이면 "2025.01.12 · 월성2호기 · 조사보고서 7쪽" */
  text: string;
  /** 그 사건 원문의 해당 쪽을 여는 앱 안 보고서 보기 주소. 사건·파일을 찾지 못하면 null (링크 없이 글만) */
  href: string | null;
}

export interface RagAnswerView {
  kind: "answer";
  sentences: { text: string; chips: RagSourceChip[] }[];
  notFound: boolean;
  keywordOnly: boolean;
  remaining: number | null;
}

export type RagView =
  | RagAnswerView
  /** 로그인 안 함·로컬 모드 (401) */
  | { kind: "login"; message: string }
  /** 오늘 한도를 다 씀 (429) */
  | { kind: "limit"; message: string; remaining: 0 }
  /** 입력 오류(400)·미설정·장애(503) 등: 서버 안내 문구 그대로, 학습은 계속 */
  | { kind: "error"; message: string; remaining: number | null };

/** 응답을 못 읽었을 때 (서버의 장애 안내와 같은 문장) */
export const RAG_FALLBACK_MESSAGE = RAG_UNAVAILABLE_MESSAGE;

/** 출처 칩 하나: 칩의 사건(eventFolder)으로 원문을 찾고, 보고 있는 사건과 다르면 사건 이름을 붙인다 */
export function sourceChip(
  c: Pick<RagCitation, "eventFolder" | "eventLabel" | "documentKind" | "page">,
  viewingEventId: string | null,
  events: readonly RagEventFiles[],
): RagSourceChip {
  const doc = citationLabel(c);
  const other = c.eventFolder !== viewingEventId;
  const event = events.find((e) => e.id === c.eventFolder);
  const file = event ? sourceFile(event.files, c.documentKind) : undefined;
  return {
    key: `${c.eventFolder}:${c.documentKind}:${c.page}`,
    text: other ? `${c.eventLabel} · ${doc}` : doc,
    href: event && file ? reportViewerHref(event, c.documentKind, c.page) : null,
  };
}

/** `/api/rag` 응답(상태 코드 + 본문) → 화면 상태. 모양이 어긋나면 장애 안내로 본다 */
export function toRagView(
  status: number,
  body: unknown,
  viewingEventId: string | null,
  events: readonly RagEventFiles[],
): RagView {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const message = typeof b.message === "string" ? b.message : null;
  const remaining = typeof b.remaining === "number" ? b.remaining : null;
  if (status === 401) return { kind: "login", message: message ?? "로그인하면 AI 조사관에게 물어볼 수 있어요." };
  if (status === 429) return { kind: "limit", message: message ?? RAG_FALLBACK_MESSAGE, remaining: 0 };
  if (status !== 200 || b.ok !== true || !Array.isArray(b.sentences)) {
    return { kind: "error", message: message ?? RAG_FALLBACK_MESSAGE, remaining };
  }
  const sentences = b.sentences as Extract<RagResponseBody, { ok: true }>["sentences"];
  return {
    kind: "answer",
    sentences: sentences.map((s) => {
      // 같은 문장 안에서 같은 사건·문서·쪽은 칩 하나로
      const chips = s.citations.map((c) => sourceChip(c, viewingEventId, events));
      return { text: s.text, chips: chips.filter((c, i) => chips.findIndex((d) => d.key === c.key) === i) };
    }),
    notFound: b.notFound === true,
    keywordOnly: b.keywordOnly === true,
    remaining,
  };
}
