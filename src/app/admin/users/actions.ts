"use server";
import { refresh } from "next/cache";
import { userRoleAdmin } from "@/composition.server";
import { parseUuid } from "@/domain/figureReview";
import { parseInviteRole, ROLE_LABEL } from "@/domain/invite";

export interface RoleFormState {
  status: "idle" | "done" | "error";
  message?: string;
}

/** 역할 변경 (관리자 세션 검사 후 DB 함수 set_user_role이 관리자 여부·마지막 관리자를 한 번 더 검사) */
export async function changeUserRole(_prev: RoleFormState, form: FormData): Promise<RoleFormState> {
  if (!userRoleAdmin) return { status: "error", message: "관리자 기능은 서버(Supabase) 연결 후에 쓸 수 있어요." };
  const userId = parseUuid(form.get("userId"));
  const role = parseInviteRole(form.get("role"));
  if (!userId || !role) return { status: "error", message: "잘못된 요청이에요. 화면을 새로고침해 주세요." };
  const result = await userRoleAdmin.setRole(userId, role);
  if (!result.ok) {
    const message =
      result.reason === "denied"
        ? "관리자만 할 수 있어요. 다시 로그인해 주세요."
        : result.reason === "lastAdmin"
          ? "마지막 관리자는 역할을 바꿀 수 없어요. 다른 사람을 먼저 관리자로 지정해 주세요."
          : result.reason === "notFound"
            ? "사용자를 찾지 못했어요. 화면을 새로고침해 주세요."
            : "저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요.";
    return { status: "error", message };
  }
  refresh();
  return { status: "done", message: `${ROLE_LABEL[role]}(으)로 바꿨어요.` };
}
