"use client";
import { displayOrder } from "@/domain/choiceOrder";
import type { Choice, Citation } from "@/domain/scenario";
import { rewardFeedback } from "@/features/reward/feedback";

const DOC_LABEL: Record<Citation["document"], string> = { investigation: "조사보고서", grade: "등급평가" };

function citationText(c: Citation) {
  return [DOC_LABEL[c.document], c.section, c.page ? `p.${c.page}` : null].filter(Boolean).join(" ");
}

/**
 * 장면 선택지 목록 (시뮬레이션·하루 3분 도전 공용). chosen이 있으면 피드백 상태로 그린다.
 * 최선이 아닌 선택을 했을 때 더 나은 선택을 차분하게 짚어 준다 (빨간색·경고 없이).
 */
export function ChoiceList({
  choices,
  chosen,
  onChoose,
}: {
  choices: Choice[];
  chosen: Choice | null;
  onChoose: (c: Choice) => void;
}) {
  return (
    <ul className="space-y-2">
      {/* 작성 순서 대신 섞은 순서로 (정답이 한 자리에 몰리지 않게, domain/choiceOrder) */}
      {displayOrder(choices).map((c, i) => {
        const picked = chosen?.id === c.id;
        const better = !!chosen && !chosen.isBest && c.isBest;
        const tone = picked
          ? c.isBest
            ? "animate-reward-best border-xp bg-xp/10"
            : "border-primary bg-primary-soft"
          : better
            ? "border-dashed border-xp bg-surface"
            : "border-line bg-surface";
        return (
          <li key={c.id}>
            <button
              type="button"
              disabled={!!chosen}
              onClick={() => {
                rewardFeedback(c.isBest ? "choice-best" : "choice");
                onChoose(c);
              }}
              className={`min-h-12 w-full rounded-button border p-3 text-left transition-colors duration-200 ease-out ${tone} disabled:cursor-default`}
            >
              {String.fromCharCode(65 + i)}. {c.label}
              {picked && c.isBest && (
                <span className="mt-1 block text-caption text-green-700 dark:text-green-300">✓ 좋은 판단이에요</span>
              )}
              {picked && !c.isBest && <span className="mt-1 block text-caption text-ink-sub">내 선택</span>}
              {better && (
                <span className="mt-1 block text-caption text-green-700 dark:text-green-300">더 나은 선택</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 고른 선택지의 해설: 실제로는 → 왜 그럴듯했나 → 놓친 단서 → 이렇게 하면 돼요 → 근거 */
export function ChoiceExplanation({ choice }: { choice: Choice }) {
  return (
    <>
      <p className="font-semibold">실제로는…</p>
      {/* 실패를 크게 강조하지 않기 (05_UXUI 7-2): 빨간 글씨 대신 차분한 왼쪽 선 */}
      <p className={`border-l-2 pl-3 ${choice.isBest ? "border-xp" : "border-line"}`}>{choice.outcomeText}</p>
      <dl className="mt-3 space-y-2">
        <div>
          <dt className="text-caption text-ink-sub">💭 당시엔 왜 그럴듯했나</dt>
          <dd>{choice.whyPlausible}</dd>
        </div>
        <div>
          <dt className="text-caption text-amber-700 dark:text-amber-300">🔍 놓친 단서</dt>
          <dd>{choice.missedCues}</dd>
        </div>
        <div className={choice.isBest ? "" : "-mx-2 rounded-button bg-xp/10 px-2 py-1.5"}>
          <dt className="text-caption text-green-700 dark:text-green-300">✅ 이렇게 하면 돼요</dt>
          <dd className={choice.isBest ? "" : "font-semibold"}>{choice.correctAction}</dd>
        </div>
        <div>
          <dt className="text-caption text-ink-sub">📄 근거</dt>
          <dd className="text-caption">{choice.citations.map(citationText).join(" · ")}</dd>
        </div>
      </dl>
    </>
  );
}
