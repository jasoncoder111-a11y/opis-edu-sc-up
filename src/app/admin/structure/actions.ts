"use server";
import { refresh } from "next/cache";
import { structureReview } from "@/composition.server";
import { parseUuid } from "@/domain/figureReview";
import { parseStructureAction } from "@/domain/structureReview";

export interface StructureReviewState {
  status: "idle" | "done" | "error";
  message?: string;
}

/** 한 사건의 타임라인·원인·조치·교훈을 게시하거나 내린다 (화면에서 확인 단계를 거친 뒤 호출). 스태프 검사 후 쓰고 DB RLS가 한 번 더 막는다 */
export async function applyStructureReview(_prev: StructureReviewState, form: FormData): Promise<StructureReviewState> {
  if (!structureReview) return { status: "error", message: "검수 기능은 서버(Supabase) 연결 후에 쓸 수 있어요." };
  const eventId = parseUuid(form.get("eventId"));
  const action = parseStructureAction(form.get("action"));
  if (!eventId || !action) return { status: "error", message: "사건을 먼저 골라 주세요." };
  const result = await structureReview.apply(eventId, action);
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "denied"
          ? "검수자·관리자만 할 수 있어요. 다시 로그인해 주세요."
          : "일부만 바뀌었을 수 있어요. 화면을 확인하고 다시 눌러 주세요.",
    };
  }
  refresh();
  if (result.changed === 0) return { status: "done", message: "바뀐 항목이 없어요." };
  return {
    status: "done",
    message: action === "publish" ? `${result.changed}개 항목을 게시했어요.` : `${result.changed}개 항목을 내렸어요.`,
  };
}
