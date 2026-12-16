"use client";
import { useRouter } from "next/navigation";
import { pickTrialScenario, type TrialCandidate } from "@/domain/guide";
import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { useProgress } from "@/features/progress/useProgress";
import { Card, ContentLabel, PageTitle } from "@/features/ui";

export interface TrialOption extends TrialCandidate {
  title: string;
  reviewed: boolean;
}

/**
 * 첫 실행 흐름의 체험 시나리오 단계 (09 G1, 05_UXUI 4절 1·5.1-3). 내 직무에 맞는 짧은 시나리오 하나를 권한다.
 * [체험 시작] 또는 [나중에 하기]를 누르면 첫 실행을 끝낸 것으로 저장한다 — 체험 중에 나가도 홈 "이어하기"에 남는다.
 */
export function TrialStep({ options }: { options: TrialOption[] }) {
  const [progress, save] = useProgress();
  const router = useRouter();
  const trial = pickTrialScenario(options, progress.jobMode);
  const finish = (href: string) => {
    save({ ...progress, guide: { ...progress.guide, firstRunDone: true } });
    router.push(href);
  };

  return (
    <div className="space-y-4">
      {/* 웅찌는 제목 오른쪽 작은 포인트(고개숙여 인사). 없으면 제목만 남는다 */}
      <div className="flex items-start justify-between gap-3">
        <PageTitle sub="장면을 보고 직접 골라 보면 쓰는 법이 금방 익숙해져요">3분 체험을 해 볼까요?</PageTitle>
        <MascotSlot placement={mascotFor({ screen: "onboarding", step: "trial" })} />
      </div>
      {trial ? (
        <>
          <Card>
            <p className="text-caption text-ink-sub">체험 시나리오 · 장면 {trial.sceneCount}개 · ⏱ 3분</p>
            <h2 className="mt-1 text-title">{trial.title}</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-ink-sub">
              <li>그 시점에 알 수 있는 정보만 보여요</li>
              <li>내가 할 일을 하나 골라요</li>
              <li>실제로는 어땠는지 해설을 봐요</li>
              <li>끝내면 도감 카드가 생기고, 짚은 장면에 따라 배지도 받아요</li>
            </ol>
            <p className="mt-3 text-caption text-ink-sub">
              실제 사건을 보고서 기반으로 재구성했어요. 당시 현장 정보와 다를 수 있어요.
            </p>
            <div className="mt-2">
              <ContentLabel reviewed={trial.reviewed} />
            </div>
          </Card>
          <button
            type="button"
            onClick={() => finish(`/sim/${encodeURIComponent(trial.id)}`)}
            className="min-h-12 w-full rounded-button bg-primary font-semibold text-on-primary"
          >
            체험 시작
          </button>
        </>
      ) : (
        <Card>
          <p className="text-ink-sub">지금은 체험할 시나리오가 없어요. 홈에서 오늘의 사건부터 둘러보세요.</p>
        </Card>
      )}
      <button
        type="button"
        onClick={() => finish("/")}
        className="min-h-12 w-full rounded-button border border-line bg-surface font-semibold"
      >
        {trial ? "나중에 하기" : "홈으로"}
      </button>
      <p className="text-center text-caption text-ink-sub">사용법은 나 › 설정 › 사용법에서 언제든 다시 볼 수 있어요</p>
    </div>
  );
}
