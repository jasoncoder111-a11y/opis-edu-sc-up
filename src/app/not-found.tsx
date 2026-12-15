import { mascotFor } from "@/domain/mascot";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { ButtonLink, PageTitle } from "@/features/ui";

export default function NotFound() {
  return (
    <div className="space-y-4">
      <PageTitle sub="주소를 다시 확인해 주세요">페이지를 찾을 수 없어요</PageTitle>
      {/* 웅찌(빼꼼)는 버튼 줄 오른쪽 끝에서 고개만 내민다. 제목 줄을 좁히지 않는다 */}
      <div className="flex items-end justify-between gap-3">
        <ButtonLink href="/">홈으로</ButtonLink>
        <MascotSlot placement={mascotFor({ screen: "notFound" })} />
      </div>
    </div>
  );
}
