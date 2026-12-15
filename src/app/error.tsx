"use client"; // 오류 화면은 클라이언트 컴포넌트여야 한다 (Next.js error.js)

import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { ButtonLink, PageTitle } from "@/features/ui";

/**
 * 페이지를 그리다 예기치 않은 오류가 났을 때 (서버 장애·일시적 연결 문제 등).
 * 원인(오류 문구)은 보이지 않는다 — 서버 오류는 운영 빌드에서 어차피 가려지고, 서버 로그에 남는다.
 * 웅찌는 앉아있기(10 계획 4.4 "서버 장애·잠시 후 다시"). 로그인 전이면 이미지가 없어 문구만 남는다.
 */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <PageTitle sub="잠시 뒤 다시 시도해 주세요. 계속되면 담당자에게 알려 주세요">잠시 문제가 생겼어요</PageTitle>
        <MascotSlot placement={mascotFor({ screen: "serverError" })} />
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex min-h-12 items-center justify-center rounded-button bg-primary px-5 font-semibold text-on-primary"
        >
          다시 시도
        </button>
        <ButtonLink href="/" variant="ghost">
          홈으로
        </ButtonLink>
      </div>
    </div>
  );
}
