import { JobModePicker } from "@/features/onboarding/JobModePicker";
import { PageTitle } from "@/features/ui";

export const metadata = { title: "직무 선택 · OPIS-EDU" };

export default function OnboardingPage() {
  return (
    <>
      <PageTitle sub="맞춤 시나리오를 준비할게요">어떤 일을 하시나요?</PageTitle>
      <JobModePicker />
    </>
  );
}
