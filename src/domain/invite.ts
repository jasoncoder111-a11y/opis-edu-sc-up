/** 초대·허용 도메인 입력 검사 (T1.7, T6.6). 순수 함수만. DB 제약(소문자)과 같은 규칙을 따른다. */
export const INVITE_ROLES = ["learner", "reviewer", "admin"] as const;
export type InviteRole = (typeof INVITE_ROLES)[number];

export const ROLE_LABEL: Record<InviteRole, string> = {
  learner: "학습자",
  reviewer: "검수자",
  admin: "관리자",
};

const DOMAIN_RE = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const LOCAL_RE = /^[^\s@]{1,64}$/;

/** 도메인 형식(예: example.co.kr)이면 소문자로 돌려주고, 아니면 null. 앞의 '@'는 떼어 준다. */
export function parseEmailDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const domain = raw.trim().toLowerCase().replace(/^@/, "");
  return DOMAIN_RE.test(domain) ? domain : null;
}

/** 메일 주소 형식이면 소문자로 돌려주고, 아니면 null. */
export function parseEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const email = raw.trim().toLowerCase();
  if (email.length > 254) return null;
  const at = email.lastIndexOf("@");
  if (at <= 0) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return LOCAL_RE.test(local) && DOMAIN_RE.test(domain) ? email : null;
}

export function parseInviteRole(raw: unknown): InviteRole | null {
  return typeof raw === "string" && (INVITE_ROLES as readonly string[]).includes(raw) ? (raw as InviteRole) : null;
}

/** 초대 상태 표시: 가입하면 수락, 아니면 대기 */
export function inviteStatus(acceptedAt: string | null): "대기" | "수락" {
  return acceptedAt ? "수락" : "대기";
}
