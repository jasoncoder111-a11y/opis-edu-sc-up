import Link from "next/link";
import { authReader } from "@/composition.server";
import { adminNavItems } from "@/domain/adminNav";
import { currentStaffRole } from "@/features/admin/currentStaffRole";
import { ButtonLink, Card } from "@/features/ui";

/** 나 화면의 계정 칸. 세션을 읽으므로 Suspense 안에서 쓴다. */
export async function AccountCard() {
  if (!authReader) return null;
  const user = await authReader.currentUser();
  // 관리자는 모든 관리자 화면, 검수자(reviewer)는 시나리오·사건 분석 검수만 (DB is_staff). 관리자 메뉴와 같은 규칙
  const adminLinks = user ? adminNavItems(await currentStaffRole()) : [];
  return (
    <Card>
      <h2 className="mb-2 font-semibold">계정</h2>
      {user ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <p className="truncate text-ink-sub">{user.email ?? "로그인됨"}</p>
            <form action="/auth/signout" method="post">
              <button type="submit" className="min-h-12 rounded-button border border-line px-4 text-caption">
                로그아웃
              </button>
            </form>
          </div>
          {adminLinks.length > 0 && (
            <div className="flex flex-wrap gap-x-5">
              {adminLinks.map((item) => (
                <Link key={item.href} href={item.href} className="inline-flex min-h-12 items-center text-primary">
                  {item.label} →
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink-sub">로그인하면 보고서 그림을 볼 수 있어요.</p>
          <ButtonLink href="/login?next=/me">로그인</ButtonLink>
        </div>
      )}
    </Card>
  );
}
