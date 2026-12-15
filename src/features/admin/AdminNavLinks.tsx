"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActiveAdminPath, type AdminNavItem } from "@/domain/adminNav";

/** 관리자 메뉴 링크. PC는 좌측 세로 목록, 모바일은 가로로 넘기는 한 줄 (UX 5.9) */
export function AdminNavLinks({ items }: { items: AdminNavItem[] }) {
  const path = usePathname();
  return (
    <nav aria-label="관리자 메뉴">
      <ul className="flex gap-1 overflow-x-auto md:flex-col md:overflow-visible">
        {items.map((item) => {
          const active = isActiveAdminPath(path, item.href);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-12 items-center rounded-button px-3 text-caption ${
                  active ? "bg-primary-soft font-semibold text-primary" : "text-ink-sub"
                }`}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
