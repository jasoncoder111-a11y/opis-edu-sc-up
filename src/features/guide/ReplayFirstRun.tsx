"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { resetGuide } from "@/domain/guide";
import { updateGuide } from "@/features/progress/useProgress";

/**
 * "처음 안내 다시 보기" (09 G4, T9.6): 첫 실행 표시·화면별 말풍선(G2)·처음 5단계 카드(G3)를 처음으로 되돌리고
 * 직무 선택부터 다시 시작한다. 학습 기록(XP·완료·도감·노트)은 그대로.
 * 저장소의 최신 진도를 읽어 가이드 칸만 바꾼다(로그인 사용자 진도가 늦게 와도 다른 기록을 덮지 않음).
 */
export function ReplayFirstRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void updateGuide(resetGuide).then(() => router.push("/onboarding"));
      }}
      className="min-h-12 w-full rounded-button border border-line bg-surface font-semibold disabled:opacity-60"
    >
      처음 안내 다시 보기
    </button>
  );
}
