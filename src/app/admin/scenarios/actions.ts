"use server";
import { refresh } from "next/cache";
import { scenarioReview } from "@/composition.server";
import { checkReviewNote, parseReviewAction, parseScenarioId, REVIEW_ACTION_LABEL } from "@/domain/scenarioReview";

export interface ScenarioReviewState {
  status: "idle" | "done" | "error";
  message?: string;
}

const DONE: Record<string, string> = {
  published: "게시했어요. 사건이 게시돼 있으면 학습자에게 보여요.",
  draft: "반려했어요. 사유는 다음 재생성 때 AI 입력으로 쓰여요.",
  review: "게시를 내렸어요. 검수 대기로 돌아갔어요.",
};

/** 게시·반려·내리기 (스태프 세션 검사 후 DB 함수 review_scenario가 상태 변경 + 검수 기록을 한 번에, RLS가 한 번 더 막는다) */
export async function reviewScenario(_prev: ScenarioReviewState, form: FormData): Promise<ScenarioReviewState> {
  if (!scenarioReview) return { status: "error", message: "검수 기능은 서버(Supabase) 연결 후에 쓸 수 있어요." };
  const id = parseScenarioId(form.get("id"));
  const action = parseReviewAction(form.get("action"));
  if (!id || !action) return { status: "error", message: "잘못된 요청이에요. 화면을 새로고침해 주세요." };
  const note = checkReviewNote(action, form.get("note"));
  if (!note.ok) return { status: "error", message: note.message };
  const result = await scenarioReview.act(id, action, note.note);
  if (!result.ok) {
    const message =
      result.reason === "denied"
        ? "검수자·관리자만 할 수 있어요. 다시 로그인해 주세요."
        : result.reason === "invalid"
          ? `지금 상태에서는 ${REVIEW_ACTION_LABEL[action]}할 수 없어요. 화면을 새로고침해 주세요.`
          : "처리하지 못했어요. 잠시 뒤에 다시 시도해 주세요.";
    return { status: "error", message };
  }
  refresh();
  return { status: "done", message: DONE[result.status] ?? "처리했어요." };
}
