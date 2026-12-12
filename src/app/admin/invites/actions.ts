"use server";
import { refresh } from "next/cache";
import { inviteAdmin } from "@/composition.server";
import { parseEmail, parseEmailDomain, parseInviteRole } from "@/domain/invite";
import type { InviteWriteResult } from "@/ports/invites";

export interface InviteFormState {
  status: "idle" | "done" | "error";
  message?: string;
}

const NOT_READY = "관리자 기능은 서버(Supabase) 연결 후에 쓸 수 있어요.";

function toState(result: InviteWriteResult, done: string, duplicate: string): InviteFormState {
  if (result.ok) return { status: "done", message: done };
  if (result.reason === "duplicate") return { status: "error", message: duplicate };
  if (result.reason === "denied") return { status: "error", message: "관리자만 할 수 있어요. 다시 로그인해 주세요." };
  return { status: "error", message: "저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요." };
}

/** 초대 추가 (관리자 권한은 DB RLS가 한 번 더 막는다) */
export async function addInvitation(_prev: InviteFormState, form: FormData): Promise<InviteFormState> {
  if (!inviteAdmin) return { status: "error", message: NOT_READY };
  const email = parseEmail(form.get("email"));
  if (!email) return { status: "error", message: "메일 주소를 다시 확인해 주세요." };
  const role = parseInviteRole(form.get("role"));
  if (!role) return { status: "error", message: "역할을 골라 주세요." };
  const result = await inviteAdmin.addInvitation(email, role);
  if (result.ok) refresh();
  return toState(result, `${email} 초대를 추가했어요.`, "이미 초대한 메일이에요.");
}

/** 대기 중인 초대 삭제 */
export async function deleteInvitation(form: FormData): Promise<void> {
  if (!inviteAdmin) return;
  const email = parseEmail(form.get("email"));
  if (!email) return;
  const result = await inviteAdmin.deletePendingInvitation(email);
  if (result.ok) refresh();
}

/** 허용 도메인 추가 */
export async function addDomain(_prev: InviteFormState, form: FormData): Promise<InviteFormState> {
  if (!inviteAdmin) return { status: "error", message: NOT_READY };
  const domain = parseEmailDomain(form.get("domain"));
  if (!domain) return { status: "error", message: "도메인 형식을 확인해 주세요. 예: example.co.kr" };
  const result = await inviteAdmin.addDomain(domain);
  if (result.ok) refresh();
  return toState(result, `${domain} 도메인을 허용했어요.`, "이미 허용한 도메인이에요.");
}

/** 허용 도메인 삭제 */
export async function removeDomain(form: FormData): Promise<void> {
  if (!inviteAdmin) return;
  const domain = parseEmailDomain(form.get("domain"));
  if (!domain) return;
  const result = await inviteAdmin.removeDomain(domain);
  if (result.ok) refresh();
}
