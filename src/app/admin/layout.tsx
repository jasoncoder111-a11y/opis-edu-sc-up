import Link from "next/link";
import { Suspense } from "react";
import { AdminGuide } from "@/features/admin/AdminGuide";
import { AdminNav } from "@/features/admin/AdminNav";

/**
 * 관리자 공통 레이아웃 (T6.1, UX 5.9): 나로 돌아가기 + 역할별 메뉴(PC 좌측 사이드바).
 * 메뉴는 길 안내일 뿐이다. 레이아웃은 화면 이동 때 다시 그려지지 않고 서버 액션도 거치지 않으므로,
 * 권한 검사는 각 화면·액션의 서버 검사(adminSession·staffSession)와 DB RLS가 그대로 맡는다.
 */
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <div className="md:flex md:items-start md:gap-6">
      <aside className="mb-4 space-y-2 md:sticky md:top-6 md:mb-0 md:w-44 md:shrink-0">
        <Link href="/me" className="inline-flex min-h-6 items-center text-caption text-ink-sub">
          ← 나
        </Link>
        <Suspense fallback={null}>
          <AdminNav />
        </Suspense>
      </aside>
      <div className="min-w-0 flex-1">
        <Suspense fallback={null}>
          <AdminGuide />
        </Suspense>
        {children}
      </div>
    </div>
  );
}
