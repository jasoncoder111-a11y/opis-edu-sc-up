import Link from "next/link";
import { Suspense } from "react";
import { repoEvents } from "@/composition";
import { choicesWithEvents } from "@/domain/plantFocus";
import { SoundToggle } from "@/features/reward/SoundToggle";
import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { FontSizePicker } from "@/features/settings/FontSizePicker";
import { MascotToggle } from "@/features/settings/MascotToggle";
import { NotificationCard } from "@/features/notifications/NotificationCard";
import { PlantFocusCard } from "@/features/settings/PlantFocusCard";
import { LeagueSettingsCard } from "@/features/team/TeamViews";
import { Card, PageTitle } from "@/features/ui";

export const metadata = { title: "설정" };

export default function SettingsPage() {
  const withEvents = [...choicesWithEvents(repoEvents.map((e) => e.unit))];
  return (
    <div className="space-y-4">
      <Link href="/me" className="text-caption text-ink-sub">
        ← 나
      </Link>
      <PageTitle>설정 · 정보</PageTitle>
      <Card>
        <h2 className="mb-2 font-semibold">직무 모드</h2>
        <Link href="/onboarding" className="inline-flex min-h-12 items-center text-primary">
          직무 다시 고르기 →
        </Link>
      </Card>
      <PlantFocusCard withEvents={withEvents} />
      <Card>
        <h2 className="mb-2 font-semibold">사용법</h2>
        <Link href="/me/settings/guide" className="inline-flex min-h-12 items-center text-primary">
          사용법 · 자주 묻는 것 보기 →
        </Link>
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">화면</h2>
        <FontSizePicker />
        <div className="mt-4">
          <MascotToggle />
        </div>
        <p className="mt-4 text-ink-sub">다크 모드는 기기 설정을 따라요.</p>
        <p className="mt-1 text-ink-sub">기기에서 &lsquo;동작 줄이기&rsquo;를 켜면 보상 애니메이션도 멈춰요.</p>
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">소리 · 진동</h2>
        <SoundToggle />
        <p className="mt-2 text-caption text-ink-sub">진동은 지원하는 기기에서만 짧게 울려요.</p>
      </Card>
      <Suspense
        fallback={
          <Card>
            <h2 className="mb-2 font-semibold">팀 목표</h2>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <LeagueSettingsCard />
      </Suspense>
      <Suspense
        fallback={
          <Card>
            <h2 className="mb-2 font-semibold">알림</h2>
            <p className="text-ink-sub">불러오는 중…</p>
          </Card>
        }
      >
        <NotificationCard />
      </Suspense>
      <Card>
        <div className="mb-2 flex items-center gap-3">
          <MascotSlot placement={mascotFor({ screen: "settings" })} />
          <h2 className="font-semibold">정보</h2>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-ink-sub">
          <li>데이터 출처: KINS 원전안전운영정보시스템(OPIS) 공개 보고서</li>
          <li>시뮬레이션은 보고서를 바탕으로 재구성했으며, 당시 현장 정보와 다를 수 있어요</li>
          <li>AI가 만든 콘텐츠는 전문가 검수 후에 공개돼요. 예시 콘텐츠는 별도로 표시해요</li>
          <li>공식 절차서와 다르면 공식 절차서를 우선하세요</li>
          <li>지금은 체험(로컬) 모드라 학습 기록이 이 기기에만 저장돼요</li>
        </ul>
      </Card>
    </div>
  );
}
