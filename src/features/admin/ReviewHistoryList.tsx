import { describeEdit } from "@/domain/contentEdit";
import { REVIEW_DECISION_LABEL } from "@/domain/scenarioReview";
import { formatDate } from "@/features/ui";
import type { ReviewHistoryItem } from "@/ports/scenarioReview";

/** 검수 이력 (승인·게시·반려·내림·고침). 고친 기록은 칸 이름과 이전 → 이후 값을 보인다 (다른 검수자 이름은 보이지 않는다) */
export function ReviewHistoryList({ history }: { history: ReviewHistoryItem[] }) {
  if (history.length === 0) return <p className="mt-1 text-caption text-ink-sub">아직 사람 검수 기록이 없어요.</p>;
  return (
    <ul aria-label="검수 이력" className="mt-2 space-y-2">
      {history.map((h, i) => {
        const edit = h.decision === "edit" ? describeEdit(h.reasonCode, h.comment) : null;
        return (
          <li key={i} className="text-caption">
            <p>
              <strong>{REVIEW_DECISION_LABEL[h.decision] ?? h.decision}</strong>
              {edit ? ` ${edit.label}` : ""} · {formatDate(h.createdAt.slice(0, 10))}
              {h.mine ? " · 나" : ""}
            </p>
            {edit ? (
              <p className="whitespace-pre-line break-words text-ink-sub">
                <del>{edit.before}</del> → {edit.after}
              </p>
            ) : (
              h.comment && <p className="whitespace-pre-line text-ink-sub">{h.comment}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
