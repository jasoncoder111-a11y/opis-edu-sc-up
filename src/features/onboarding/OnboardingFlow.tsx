"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { firstRunStep } from "@/domain/guide";
import { useProgress } from "@/features/progress/useProgress";
import { JobModePicker } from "./JobModePicker";
import { PlantFocusPicker } from "./PlantFocusPicker";

/**
 * 온보딩 2단계: 직무(5.1) → 내 노형·발전소(5.1-2, 건너뛸 수 있음) → 첫 실행이면 3분 체험 안내(5.1-3, T9.3), 아니면 홈
 */
export function OnboardingFlow({ mascot, withEvents }: { mascot: ReactNode; withEvents: readonly string[] }) {
  const [step, setStep] = useState<"job" | "plant">("job");
  const [progress, save] = useProgress();
  const router = useRouter();
  const heading = useRef<HTMLHeadingElement>(null);
  // 첫 실행이면 체험 안내로, 설정에서 다시 고른 것이면 홈으로
  const next = () => router.push(firstRunStep(progress) === "done" ? "/" : "/onboarding/trial");
  // 단계가 바뀌면 화면낭독기·키보드 사용자가 새 제목부터 읽도록 초점을 옮긴다
  useEffect(() => {
    if (step === "plant") heading.current?.focus();
  }, [step]);

  const [title, sub] =
    step === "job"
      ? ["어떤 일을 하시나요?", "맞춤 시나리오를 준비할게요"]
      : ["어디에서 일하시나요?", "고르면 닮은 사건부터 보여드려요"];

  return (
    <>
      {/* 웅찌는 제목 오른쪽 작은 포인트. 없으면 제목만 남는다 */}
      <div className="flex items-start justify-between gap-3">
        <header className="mb-4">
          <h1 ref={heading} tabIndex={-1} className="text-display outline-none">
            {title}
          </h1>
          <p className="mt-1 text-ink-sub">{sub}</p>
        </header>
        {mascot}
      </div>
      {step === "job" ? (
        <JobModePicker onDone={() => setStep("plant")} />
      ) : (
        <div className="space-y-3">
          <PlantFocusPicker
            initial={progress.plantFocus}
            withEvents={withEvents}
            // 첫 실행이면 체험 안내로 이어지므로 "다음", 설정에서 다시 고를 때는 기존대로 "시작하기"(홈으로)
            submitLabel={firstRunStep(progress) === "done" ? "시작하기" : "다음"}
            onSubmit={(plantFocus) => {
              save({ ...progress, plantFocus });
              next();
            }}
          />
          <button
            type="button"
            onClick={next}
            className="min-h-12 w-full rounded-button border border-line bg-surface font-semibold"
          >
            나중에 고를게요
          </button>
          <p className="text-center text-caption text-ink-sub">설정에서 언제든 바꿀 수 있어요</p>
        </div>
      )}
    </>
  );
}
