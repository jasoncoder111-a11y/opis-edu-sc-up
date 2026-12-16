import Link from "next/link";
import { mascotFor } from "@/domain/mascot";
import { UsageGuide } from "@/features/guide/UsageGuide";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { SITE_NAME } from "@/features/brand/site";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "사용법" };

export default function UsageGuidePage() {
  return (
    <div className="space-y-4">
      <Link href="/me/settings" className="inline-flex min-h-12 items-center text-caption text-ink-sub">
        ← 설정
      </Link>
      {/* 웅찌: 설정·정보와 같은 경청하는 자세(10_ 4.2 "나 > 설정 > 정보·사용법") */}
      <div className="flex items-start justify-between gap-3">
        <PageTitle sub="3분이면 한 사건을 판단해 볼 수 있어요">사용법</PageTitle>
        <MascotSlot placement={mascotFor({ screen: "settings" })} />
      </div>
      <UsageGuide />
      {/* 비공식 표기는 상단 바에 두지 않고 여기와 공유 미리보기에만 (12_브랜딩 2-1절) */}
      <p className="text-caption text-ink-sub">
        {SITE_NAME}은 KINS OPIS 공개 보고서로 만든 비공식 교육용 앱이에요. KINS 공식 앱이 아니에요.
      </p>
    </div>
  );
}
