/**
 * 관리자 화면 메뉴와 역할별 노출 규칙 (T6.1). 순수 함수.
 * 메뉴는 길 안내일 뿐이고, 실제 권한 검사는 각 화면의 서버 검사(adminSession·staffSession)와 DB RLS가 한다.
 */

/** 관리자 화면에 들어올 수 있는 역할. 학습자·비로그인·로컬 모드는 null */
export type StaffRole = "admin" | "reviewer";

/** admin: 관리자만, staff: 검수자(reviewer)·관리자 (DB is_staff()와 같은 규칙) */
export type AdminAccess = "admin" | "staff";

export interface AdminNavItem {
  href: string;
  label: string;
  access: AdminAccess;
}

/** 지금 있는 관리자 화면만. 순서는 나 화면 링크와 같다 */
export const ADMIN_NAV: readonly AdminNavItem[] = [
  { href: "/admin/invites", label: "초대 관리", access: "admin" },
  { href: "/admin/users", label: "사용자 역할", access: "admin" },
  { href: "/admin/events", label: "사건 관리", access: "admin" },
  { href: "/admin/figures", label: "그림 검수", access: "admin" },
  { href: "/admin/ai-profiles", label: "AI 프로필", access: "admin" },
  { href: "/admin/ai-usage", label: "AI 사용량", access: "admin" },
  { href: "/admin/scenarios", label: "시나리오 검수", access: "staff" },
  { href: "/admin/structure", label: "사건 분석 검수", access: "staff" },
];

/** 기존 서버 검사 두 개(관리자 여부, 스태프 여부)를 역할 하나로 */
export function staffRole(isAdmin: boolean, isStaff: boolean): StaffRole | null {
  if (isAdmin) return "admin";
  return isStaff ? "reviewer" : null;
}

export function canAccess(role: StaffRole | null, access: AdminAccess): boolean {
  if (role === "admin") return true;
  return role === "reviewer" && access === "staff";
}

/** 이 역할에게 보일 메뉴. 권한 없는 사람에게는 빈 목록 */
export function adminNavItems(role: StaffRole | null): AdminNavItem[] {
  return ADMIN_NAV.filter((item) => canAccess(role, item.access));
}

/** 현재 경로가 이 메뉴 아래인지 (/admin/scenarios?id=… 같은 상세 포함) */
export function isActiveAdminPath(path: string, href: string): boolean {
  return path === href || path.startsWith(`${href}/`);
}
