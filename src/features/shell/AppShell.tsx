"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { OfflineBanner } from "@/features/pwa/OfflineBanner";
import { ServiceWorkerRegistrar } from "@/features/pwa/ServiceWorkerRegistrar";
import { TopBar } from "./TopBar";

const WebFont = dynamic(() => import("./WebFont"), { ssr: false });

const TABS = [
  { href: "/", label: "홈", icon: "🏠" },
  { href: "/events", label: "사건", icon: "📚" },
  { href: "/collection", label: "도감", icon: "🗂️" },
  { href: "/me", label: "나", icon: "🙂" },
] as const;

/**
 * 상단 바 + 하단 탭 4개. 시뮬레이션·온보딩·하루 3분 도전은 집중 모드라 둘 다 숨긴다 (UX 3·5.0·5.3절).
 * 관리자 화면은 자기 메뉴(좌측 사이드바)를 쓰므로 상단 바를 두지 않는다.
 * 오프라인 배너는 모든 화면 맨 위에 둔다(집중 모드 포함, 05_UXUI 7절·T3.12).
 */
export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const focus = path.startsWith("/sim") || path.startsWith("/onboarding") || path.startsWith("/daily");
  // 관리자 화면은 PC 우선(좌측 사이드바·검수 원문 PDF 분할)이라 넓게 (모바일은 그대로 한 단, UX 5.9)
  const wide = path.startsWith("/admin");
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <div className={`mx-auto flex min-h-dvh w-full flex-col ${wide ? "max-w-7xl" : "max-w-xl"}`}>
      <WebFont />
      <ServiceWorkerRegistrar />
      <OfflineBanner />
      {!focus && !wide && <TopBar />}
      <main className={`flex-1 px-4 ${focus || wide ? "pt-6" : "pt-2"} ${focus ? "pb-6" : "pb-24"}`}>{children}</main>
      {!focus && (
        <nav
          aria-label="주요 메뉴"
          className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 backdrop-blur"
        >
          <ul className="mx-auto grid max-w-xl grid-cols-4">
            {TABS.map((t) => (
              <li key={t.href}>
                <Link
                  href={t.href}
                  aria-current={active(t.href) ? "page" : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center text-caption ${
                    active(t.href) ? "text-primary" : "text-ink-sub"
                  }`}
                >
                  <span aria-hidden className="text-lg leading-none">
                    {t.icon}
                  </span>
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
