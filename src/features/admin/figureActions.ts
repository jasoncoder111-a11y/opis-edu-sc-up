"use server";
import { refresh } from "next/cache";
import { figureReview } from "@/composition.server";
import { parseFigureStatus, parseUuid } from "@/domain/figureReview";

export interface FigureBulkState {
  status: "idle" | "done" | "error";
  message?: string;
}

/** 그림 1장 상태 변경 (관리자 세션 검사 후 쓰고, DB RLS가 한 번 더 막는다) */
export async function setFigureStatus(form: FormData): Promise<void> {
  if (!figureReview) return;
  const id = parseUuid(form.get("id"));
  const status = parseFigureStatus(form.get("status"));
  if (!id || !status) return;
  const result = await figureReview.setStatus(id, status);
  if (result.ok) refresh();
}

/** 한 사건의 그림 모두 게시 (화면에서 확인 단계를 거친 뒤 호출) */
export async function publishEventFigures(_prev: FigureBulkState, form: FormData): Promise<FigureBulkState> {
  if (!figureReview) return { status: "error", message: "관리자 기능은 서버(Supabase) 연결 후에 쓸 수 있어요." };
  const eventId = parseUuid(form.get("eventId"));
  if (!eventId) return { status: "error", message: "사건을 먼저 골라 주세요." };
  const result = await figureReview.publishEvent(eventId);
  if (!result.ok) {
    return {
      status: "error",
      message:
        result.reason === "denied" ? "관리자만 할 수 있어요. 다시 로그인해 주세요." : "게시하지 못했어요. 잠시 뒤에 다시 시도해 주세요.",
    };
  }
  refresh();
  return {
    status: "done",
    message: result.changed > 0 ? `그림 ${result.changed}장을 게시했어요.` : "이미 모두 게시·검수된 사건이에요.",
  };
}
