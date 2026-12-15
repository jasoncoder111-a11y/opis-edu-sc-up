import { adminNavItems } from "@/domain/adminNav";
import { AdminNavLinks } from "./AdminNavLinks";
import { currentStaffRole } from "./currentStaffRole";

/**
 * 관리자 공통 메뉴 (T6.1). 역할에 맞는 화면만 보이고, 권한이 없으면 아무것도 그리지 않는다
 * (각 화면은 지금처럼 자기 안내를 보여준다). 세션을 읽으므로 Suspense 안에서 쓴다.
 */
export async function AdminNav() {
  const items = adminNavItems(await currentStaffRole());
  if (items.length === 0) return null;
  return <AdminNavLinks items={items} />;
}
