import { ButtonLink, Card, PageTitle } from "@/features/ui";

export const metadata = { title: "로그인 · OPIS-EDU" };

export default function LoginPage() {
  return (
    <div className="space-y-4">
      <PageTitle sub="관리자 초대를 받은 메일로 로그인 링크를 보내드려요">로그인</PageTitle>
      <Card>
        <p className="text-ink-sub">
          매직링크 로그인은 서버 연결 후 열려요. 지금은 로그인 없이 체험할 수 있어요.
        </p>
      </Card>
      <ButtonLink href="/">체험 시작</ButtonLink>
    </div>
  );
}
