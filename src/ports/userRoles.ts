/** 가입한 사용자의 역할 관리 포트 (T6.6). 실제 권한 검사는 DB(admin_list_users·set_user_role: 관리자만)가 한다. */
import type { InviteRole } from "@/domain/invite";

export interface RegisteredUser {
  id: string;
  /** 가입 이메일 (개인정보: 관리자 화면에만 표시, 기록에 남기지 않음). 목록 함수(018) 적용 전 DB에서는 null */
  email: string | null;
  /** 표시 이름 (가입 때 메일 앞부분으로 채워짐, 본인이 바꿀 수 있음) */
  displayName: string | null;
  role: InviteRole;
  createdAt: string;
  /** 지금 로그인한 관리자 본인 */
  isMe: boolean;
}

/** denied: 관리자 아님·로그인 전, lastAdmin: 마지막 관리자를 내리려 함, notFound: 없는 사용자, failed: 그 밖 */
export type RoleChangeResult = { ok: true } | { ok: false; reason: "denied" | "lastAdmin" | "notFound" | "failed" };

export interface UserRoleAdmin {
  /** 관리자가 아니거나 로그인 전이면 null */
  load(): Promise<RegisteredUser[] | null>;
  setRole(userId: string, role: InviteRole): Promise<RoleChangeResult>;
}
