import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { ButtonLink, PageTitle } from "@/features/ui";

export default function NotFound() {
  return (
    <div className="space-y-4">
      <MascotSlot placement={mascotFor({ screen: "notFound" })} />
      <PageTitle sub="주소를 다시 확인해 주세요">페이지를 찾을 수 없어요</PageTitle>
      <ButtonLink href="/">홈으로</ButtonLink>
    </div>
  );
}
