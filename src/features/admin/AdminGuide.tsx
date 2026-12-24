import { AdminFirstGuide } from "./AdminFirstGuide";
import { currentStaffRole } from "./currentStaffRole";

/** 검수자·관리자에게만 첫 사용 안내를 그린다 (세션을 읽으므로 Suspense 안에서 쓴다). 로컬 체험 모드는 역할이 없어 그리지 않는다. */
export async function AdminGuide() {
  const role = await currentStaffRole();
  return role ? <AdminFirstGuide /> : null;
}
