"use server";
import { refresh, updateTag } from "next/cache";
import { eventAdmin, learnerEventsTag } from "@/composition.server";
import { EVENT_STATUS_LABEL, parseCauseTags, parseEventStatus, parseFlag } from "@/domain/eventAdmin";
import { parseUuid } from "@/domain/figureReview";
import type { CauseTag } from "@/domain/scenario";
import type { EventAdminWriteResult } from "@/ports/eventAdmin";

export interface EventAdminState {
  status: "idle" | "done" | "error";
  message?: string;
}

const NOT_CONNECTED: EventAdminState = { status: "error", message: "관리자 기능은 서버(Supabase) 연결 후에 쓸 수 있어요." };
const BAD_REQUEST: EventAdminState = { status: "error", message: "잘못된 요청이에요. 화면을 새로고침해 주세요." };

function failed(result: Exclude<EventAdminWriteResult, { ok: true }>): EventAdminState {
  const message =
    result.reason === "denied"
      ? "관리자만 할 수 있어요. 다시 로그인해 주세요."
      : result.reason === "notFound"
        ? "대상을 찾지 못했거나 그사이 바뀌었어요. 화면을 새로고침해 주세요."
        : "저장하지 못했어요. 잠시 뒤에 다시 시도해 주세요.";
  return { status: "error", message };
}

/** 안전문화 결여 상향 여부 보정 (관리자 세션 검사 후 쓰고, DB RLS가 한 번 더 막는다) */
export async function setEventSafetyCulture(_prev: EventAdminState, form: FormData): Promise<EventAdminState> {
  if (!eventAdmin) return NOT_CONNECTED;
  const id = parseUuid(form.get("id"));
  const value = parseFlag(form.get("value"));
  if (!id || value === null) return BAD_REQUEST;
  const result = await eventAdmin.setSafetyCulture(id, value);
  if (!result.ok) return failed(result);
  updateTag(learnerEventsTag); // 학습자 사건 목록·상세의 안전문화 칩에 바로 반영
  refresh();
  return { status: "done", message: value ? "안전문화 결여 상향으로 표시했어요." : "안전문화 결여 상향 표시를 뺐어요." };
}

/** 사건 상태 변경 (화면에서 확인 단계를 거친 뒤 호출. 확인 때 본 상태와 다르면 바꾸지 않는다) */
export async function setEventStatus(_prev: EventAdminState, form: FormData): Promise<EventAdminState> {
  if (!eventAdmin) return NOT_CONNECTED;
  const id = parseUuid(form.get("id"));
  const from = parseEventStatus(form.get("from"));
  const to = parseEventStatus(form.get("to"));
  if (!id || !from || !to || from === to) return BAD_REQUEST;
  const result = await eventAdmin.setStatus(id, from, to);
  if (!result.ok) return failed(result);
  updateTag(learnerEventsTag); // 게시 여부가 바뀌면 학습자에게 적용되는 보정 값도 바뀐다
  refresh();
  return { status: "done", message: `상태를 '${EVENT_STATUS_LABEL[to]}'(으)로 바꿨어요.` };
}

async function saveTags(form: FormData, save: (id: string, tags: CauseTag[]) => Promise<EventAdminWriteResult>): Promise<EventAdminState> {
  const id = parseUuid(form.get("id"));
  if (!id) return BAD_REQUEST;
  const tags = parseCauseTags(form.getAll("tags"));
  if (!tags) return { status: "error", message: "원인유형 태그를 한 개 이상 골라 주세요." };
  const result = await save(id, tags);
  if (!result.ok) return failed(result);
  refresh();
  return { status: "done", message: "원인유형 태그를 저장했어요." };
}

/** 원인 1개의 원인유형 태그 보정 */
export async function setCauseTags(_prev: EventAdminState, form: FormData): Promise<EventAdminState> {
  if (!eventAdmin) return NOT_CONNECTED;
  return saveTags(form, eventAdmin.setCauseTags);
}

/** 교훈 1개의 원인유형 태그 보정 (원인과 같은 규칙: CAUSE_TAGS만, 1개 이상) */
export async function setLessonTags(_prev: EventAdminState, form: FormData): Promise<EventAdminState> {
  if (!eventAdmin) return NOT_CONNECTED;
  return saveTags(form, eventAdmin.setLessonTags);
}
