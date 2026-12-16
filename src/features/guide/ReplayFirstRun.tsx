"use client";
import { useRouter } from "next/navigation";
import { useProgress } from "@/features/progress/useProgress";

/** "처음 안내 다시 보기" (09 G4): 첫 실행 표시만 되돌리고 직무 선택부터 다시 시작한다. 학습 기록은 그대로 */
export function ReplayFirstRun() {
  const [progress, save] = useProgress();
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        save({ ...progress, guide: { ...progress.guide, firstRunDone: false } });
        router.push("/onboarding");
      }}
      className="min-h-12 w-full rounded-button border border-line bg-surface font-semibold"
    >
      처음 안내 다시 보기
    </button>
  );
}
