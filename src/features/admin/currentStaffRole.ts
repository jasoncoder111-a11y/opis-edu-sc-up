import { inviteAdmin, scenarioReview } from "@/composition.server";
import { staffRole, type StaffRole } from "@/domain/adminNav";

/**
 * 지금 로그인한 사람의 관리자 화면 역할 (T6.1). 기존 서버 검사(초대 관리의 관리자 검사, 시나리오 검수의 스태프 검사)를 그대로 쓴다.
 * 로컬 모드·비로그인·학습자는 null. 세션을 읽으므로 Suspense 안에서 쓴다.
 */
export async function currentStaffRole(): Promise<StaffRole | null> {
  const [admin, staff] = await Promise.all([
    inviteAdmin ? inviteAdmin.isAdmin() : false,
    scenarioReview ? scenarioReview.isStaff() : false,
  ]);
  return staffRole(admin, staff);
}
