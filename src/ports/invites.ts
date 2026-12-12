/** 초대·허용 도메인 관리 포트 (T1.7, T6.6). 실제 권한 검사는 DB(RLS: 관리자만)가 한다. */
import type { InviteRole } from "@/domain/invite";

export interface Invitation {
  email: string;
  role: InviteRole;
  createdAt: string;
  acceptedAt: string | null;
}

export interface AllowedDomain {
  domain: string;
  createdAt: string;
}

export interface InviteData {
  invitations: Invitation[];
  domains: AllowedDomain[];
}

/** 쓰기 결과. duplicate: 이미 있는 값, denied: 권한 없음(관리자 아님·로그인 전), failed: 그 밖의 실패 */
export type InviteWriteResult = { ok: true } | { ok: false; reason: "duplicate" | "denied" | "failed" };

export interface InviteAdmin {
  /** 로그인한 사용자가 관리자인지 (프로필 역할 기준) */
  isAdmin(): Promise<boolean>;
  /** 관리자가 아니거나 로그인 전이면 null */
  load(): Promise<InviteData | null>;
  addInvitation(email: string, role: InviteRole): Promise<InviteWriteResult>;
  /** 대기 중인 초대만 지운다 */
  deletePendingInvitation(email: string): Promise<InviteWriteResult>;
  addDomain(domain: string): Promise<InviteWriteResult>;
  removeDomain(domain: string): Promise<InviteWriteResult>;
}
