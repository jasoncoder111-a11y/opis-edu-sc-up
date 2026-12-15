import Link from "next/link";
import { authReader, inviteAdmin, scenarioReview } from "@/composition.server";
import { ButtonLink, Card } from "@/features/ui";

/** 나 화면의 계정 칸. 세션을 읽으므로 Suspense 안에서 쓴다. */
export async function AccountCard() {
  if (!authReader) return null;
  const user = await authReader.currentUser();
  const [admin, staff] = user
    ? await Promise.all([inviteAdmin ? inviteAdmin.isAdmin() : false, scenarioReview ? scenarioReview.isStaff() : false])
    : [false, false];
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
          {(admin || staff) && (
            <div className="flex flex-wrap gap-x-5">
              {admin && (
                <>
                  <Link href="/admin/invites" className="inline-flex min-h-12 items-center text-primary">
                    초대 관리 →
                  </Link>
                  <Link href="/admin/figures" className="inline-flex min-h-12 items-center text-primary">
                    그림 검수 →
                  </Link>
                </>
              )}
              {/* 시나리오 검수는 검수자(reviewer)도 쓴다 (DB is_staff) */}
              <Link href="/admin/scenarios" className="inline-flex min-h-12 items-center text-primary">
                시나리오 검수 →
              </Link>
              <Link href="/admin/structure" className="inline-flex min-h-12 items-center text-primary">
                사건 분석 검수 →
              </Link>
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
