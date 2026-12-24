import { Suspense } from "react";
import { serverMode } from "@/composition.server";
import { safeNextPath } from "@/domain/safeRedirect";
import { LoginForm } from "@/features/auth/LoginForm";
import { sendLoginLink } from "./actions";
import { ButtonLink, Card, PageTitle } from "@/features/ui";
import { socialMetadata } from "@/features/brand/site";

export const metadata = socialMetadata("로그인", "초대받은 메일로 로그인 링크를 받아 학습 기록을 이어 가세요");

async function LoginFormWithNext({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : null);
  const failed = sp.error === "link";
  return (
    <>
      {failed && (
        <p role="alert" className="mb-3 text-caption text-red-700 dark:text-danger">
          링크가 만료됐거나 이미 쓰였어요. 새 링크를 받아 주세요.
        </p>
      )}
      <LoginForm sendLoginLink={sendLoginLink} next={next} />
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <div className="space-y-4">
      <PageTitle sub="관리자 초대를 받은 메일로 로그인 링크를 보내드려요">로그인</PageTitle>
      <Card>
        {serverMode === "supabase" ? (
          <Suspense fallback={<LoginForm sendLoginLink={sendLoginLink} />}>
            <LoginFormWithNext searchParams={searchParams} />
          </Suspense>
        ) : (
          <p className="text-ink-sub">
            매직링크 로그인은 서버 연결 후 열려요. 지금은 로그인 없이 체험할 수 있어요.
          </p>
        )}
      </Card>
      <ButtonLink href="/" variant="ghost">
        로그인 없이 체험
      </ButtonLink>
    </div>
  );
}
