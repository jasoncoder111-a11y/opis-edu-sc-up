"use server";
import { refresh } from "next/cache";
import { contentEditor } from "@/composition.server";
import { parseEditTarget, parseEditValue } from "@/domain/contentEdit";

export interface ContentEditState {
  status: "idle" | "done" | "error";
  message?: string;
}

/**
 * 검수 화면에서 내용 한 칸 고치기 (T6.3). 스태프 세션 검사 후 DB 함수 edit_content가
 * RLS·게시 상태 가드 아래에서 고치고 reviews에 'edit' 기록을 한 번에 남긴다. 게시 상태는 바꾸지 않는다.
 */
export async function editContent(_prev: ContentEditState, form: FormData): Promise<ContentEditState> {
  if (!contentEditor) return { status: "error", message: "고치기는 서버(Supabase) 연결 후에 쓸 수 있어요." };
  const target = parseEditTarget(form.get("table"), form.get("id"), form.get("column"));
  if (!target) return { status: "error", message: "잘못된 요청이에요. 화면을 새로고침해 주세요." };
  const value = parseEditValue(target.field.kind, form.get("value"));
  if (!value.ok) return { status: "error", message: value.message };
  const result = await contentEditor.edit(target.table, target.id, target.column, value.value);
  if (!result.ok) {
    const message = {
      denied: "검수자·관리자만 고칠 수 있어요. 다시 로그인해 주세요.",
      invalid: "이 형식으로는 저장할 수 없어요. 내용을 확인해 주세요.",
      missing: "항목을 찾지 못했어요. 화면을 새로고침해 주세요.",
      failed: "저장하지 못했어요. 바뀐 것은 없어요. 잠시 뒤 다시 시도해 주세요.",
    }[result.reason];
    return { status: "error", message };
  }
  if (!result.changed) return { status: "done", message: "바뀐 내용이 없어요." };
  refresh();
  return { status: "done", message: `${target.field.label}을(를) 저장했어요. 고친 기록이 남았어요.` };
}
