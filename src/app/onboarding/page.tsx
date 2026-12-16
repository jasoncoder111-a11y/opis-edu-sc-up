import { repoEvents } from "@/composition";
import { mascotFor } from "@/domain/mascot";
import { choicesWithEvents } from "@/domain/plantFocus";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { OnboardingFlow } from "@/features/onboarding/OnboardingFlow";

export const metadata = { title: "직무 선택 · OPIS-EDU" };

export default function OnboardingPage() {
  const withEvents = [...choicesWithEvents(repoEvents.map((e) => e.unit))];
  return <OnboardingFlow mascot={<MascotSlot placement={mascotFor({ screen: "onboarding" })} />} withEvents={withEvents} />;
}
