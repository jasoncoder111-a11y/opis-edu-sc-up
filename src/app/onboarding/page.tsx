import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { JobModePicker } from "@/features/onboarding/JobModePicker";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "직무 선택 · OPIS-EDU" };

export default function OnboardingPage() {
  return (
    <>
      {/* 웅찌는 제목 오른쪽 작은 포인트. 없으면 제목만 남는다 */}
      <div className="flex items-start justify-between gap-3">
        <PageTitle sub="맞춤 시나리오를 준비할게요">어떤 일을 하시나요?</PageTitle>
        <MascotSlot placement={mascotFor({ screen: "onboarding" })} />
      </div>
      <JobModePicker />
    </>
  );
}
