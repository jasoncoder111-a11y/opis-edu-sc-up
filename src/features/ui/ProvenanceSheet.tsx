"use client";
import { useId, useRef } from "react";
import rubrics from "../../../pipeline/rubrics.json";
import { reportViewerHref, type OpisEvent } from "@/domain/event";
import { SOURCE_DOC_LABEL, seoulDate, sourceFile, type Provenance } from "@/domain/provenance";
import type { QaStatus } from "@/domain/scenario";
import { scoreCells } from "@/domain/scenarioReview";
import { ContentLabel } from "./index";

const QA_LOOP_LABEL: Record<QaStatus, string> = {
  passed: "통과",
  needs_attention: "통과선 미달 → 확인 뒤 게시",
  pending: "평가 전",
};

export interface ProvenanceSheetProps {
  /** isHumanReviewed 결과 (구조화는 게시 행만 오므로 true) */
  reviewed: boolean;
  /** 사람 게시 콘텐츠의 ai_provenance. 예시·기록 없음이면 null (지어내지 않는다) */
  provenance: Provenance | null;
  rubric: "scenario" | "structure";
  event: Pick<OpisEvent, "id" | "eventDate" | "files">;
  qaStatus?: QaStatus;
  reviewedAt?: string | null;
  /** false면 근거 쪽 목록을 숨긴다 (시뮬레이션 진행 중: 사후편향 방지, 완료 화면에서 보여 줌) */
  showSources?: boolean;
}

/** AI 라벨 + ⓘ 출처 패널 트리거 (05_UXUI 7-1). 라벨 바로 옆에 둔다 */
export function LabelWithSource(props: ProvenanceSheetProps) {
  return (
    <div className="flex items-center gap-1">
      <ContentLabel reviewed={props.reviewed} kind={props.rubric} />
      <ProvenanceSheet {...props} />
    </div>
  );
}

/**
 * ⓘ 패널 (바텀시트): 모델명, 생성일, 근거 문서·쪽 목록(탭하면 원문), 검수루프 점수, 검수 상태.
 * 네이티브 <dialog>.showModal(): 바깥은 비활성(포커스 가둠), Esc로 닫힘, 닫으면 ⓘ 버튼으로 포커스를 돌린다.
 */
export function ProvenanceSheet({
  reviewed,
  provenance,
  rubric,
  event,
  qaStatus,
  reviewedAt,
  showSources = true,
}: ProvenanceSheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const p = provenance;
  const cells = p?.qaScores ? scoreCells(p.qaScores, rubrics[rubric]) : [];
  const reviewedDate = seoulDate(reviewedAt);
  // 시나리오는 AI 교차 검수만 거쳤다. 사람이 검수했다고 쓰지 않는다 (docs/15)
  const status = rubric === "structure" ? "✓ 사람 검수 후 게시" : "🤖 AI 교차 검수 후 게시 · 전문가 미검수";
  const madeBy = rubric === "structure" ? "만들고 사람이 검수했어요." : "만들고 다른 AI가 원문과 대조했어요. 전문가 검수는 아직이에요.";

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-label="출처 정보 보기"
        data-guide="provenance"
        onClick={() => dialog.current?.showModal()}
        className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-chip text-ink-sub"
      >
        ⓘ
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => trigger.current?.focus()}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close(); // 바깥(배경) 탭
        }}
        className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-t-card border border-line bg-surface p-0 text-ink backdrop:bg-ink/40"
      >
        <div className="space-y-4 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start justify-between gap-3">
            <h2 id={titleId} className="text-title">
              출처 정보
            </h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="닫기"
              className="flex min-h-11 min-w-11 items-center justify-center text-xl"
            >
              ✕
            </button>
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
            <dt className="text-caption text-ink-sub">검수 상태</dt>
            <dd>
              {reviewed ? `${status}${reviewedDate ? ` (${reviewedDate})` : ""}` : "🤖 예시 · 미검수"}
              {qaStatus && reviewed && (
                <span className="block text-caption text-ink-sub">
                  AI 검수루프: {p?.authored && !p.qaScores ? "평가 모델 없음 (Claude 작성 · 규칙 검사만 통과)" : QA_LOOP_LABEL[qaStatus]}
                </span>
              )}
            </dd>
            {p && (
              <>
                <dt className="text-caption text-ink-sub">모델</dt>
                <dd className="break-all">
                  {p.model ?? "기록 없음"}
                  {p.modelsUsed.length > 0 && (
                    <span className="block text-caption text-ink-sub">함께 쓴 모델: {p.modelsUsed.join(", ")}</span>
                  )}
                </dd>
                <dt className="text-caption text-ink-sub">생성일</dt>
                <dd>{seoulDate(p.generatedAt) ?? "기록 없음"}</dd>
              </>
            )}
          </dl>

          {!p ? (
            <p className="text-caption text-ink-sub">
              {reviewed
                ? "이 콘텐츠의 출처 기록이 아직 없어요."
                : "사람 검수 전 예시 콘텐츠라 모델·근거·점수 기록이 없어요. 공식 절차서를 우선하세요."}
            </p>
          ) : (
            <>
              <section>
                <h3 className="mb-1 font-semibold">근거 문서·쪽</h3>
                {!showSources ? (
                  <p className="text-caption text-ink-sub">근거 쪽 목록은 시뮬레이션을 마치면 보여요.</p>
                ) : p.sourceRefs.length === 0 ? (
                  <p className="text-caption text-ink-sub">기록 없음</p>
                ) : (
                  <ul className="flex flex-wrap gap-2">
                    {p.sourceRefs.map((r) => {
                      const file = sourceFile(event.files, r.document);
                      const label = `${SOURCE_DOC_LABEL[r.document]} ${r.page}쪽`;
                      return (
                        <li key={`${r.document}-${r.page}`}>
                          {file ? (
                            <a
                              href={reportViewerHref(event, r.document, r.page)}
                              target="_blank"
                              className="inline-flex min-h-11 items-center rounded-chip border border-line px-3 text-caption text-primary"
                            >
                              📄 {label}
                            </a>
                          ) : (
                            <span className="inline-flex min-h-11 items-center px-1 text-caption">{label}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              <section>
                <h3 className="mb-1 font-semibold">AI 검수루프 점수</h3>
                {cells.length === 0 ? (
                  <p className="text-caption text-ink-sub">기록 없음</p>
                ) : (
                  <>
                    <ul className="space-y-1">
                      {cells.map((c) => (
                        <li key={c.key} className="flex justify-between gap-3 text-caption">
                          <span>{c.label}</span>
                          <span className={c.ok ? "" : "text-ink-sub"}>
                            {c.score ?? "–"}/5 <span className="text-ink-sub">(통과선 {c.min})</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    {p.qaIterations > 0 && (
                      <p className="mt-1 text-caption text-ink-sub">검수루프 {p.qaIterations}회 · 마지막 회차 점수</p>
                    )}
                  </>
                )}
              </section>
              <p className="text-caption text-ink-sub">
                {reviewed ? `AI가 KINS OPIS 공개 보고서로 ${madeBy}` : "AI가 KINS OPIS 공개 보고서로 만들었고, 아직 사람 검수 전이에요."}{" "}
                보고서 기반이라 한계가 있어요. 공식 절차서를 우선하세요.
              </p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
