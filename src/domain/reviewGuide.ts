/**
 * 검수자·관리자 첫 사용 안내와 검수 체크리스트 문구 (09_첫사용가이드 G6, T9.7).
 * 문구 원본은 이 파일 한 곳이다. 화면은 이것을 그리기만 한다.
 * 운영 방침(12-17, docs/15): AI 교차 검수를 통과한 것만 사람이 게시하고 "전문가 미검수"로 표시하며,
 * "사람 확인 필요" 판정은 전문가 검수 전까지 게시하지 않는다.
 */

export interface GuideItem {
  /** 접근성 이름·키로 쓰는 고정 값 */
  id: string;
  /** 한 줄 질문 (예/아니오로 답할 수 있게) */
  text: string;
  /** 어디서 어떻게 보는지 한 줄 */
  hint: string;
}

/** 시나리오 검수 화면 체크리스트 */
export const SCENARIO_CHECKLIST: readonly GuideItem[] = [
  { id: "citation", text: "선택지의 근거가 인용한 쪽에 실제로 있나요?", hint: "근거 쪽 칩을 누르면 왼쪽 원문이 그 쪽으로 가요. 없으면 근거를 고치거나 인용 없음 경고를 남겨 두지 마세요." },
  { id: "hindsight", text: "장면에 그 시점에 알 수 있던 정보만 쓰였나요?", hint: "서술·보이는 정보·질문·선택지에 결과나 사후 조사 내용이 있으면 고쳐 주세요(사후편향)." },
  { id: "best", text: "최선이 원문과 안전 측면에서 맞고, 오답이 원문에서 적절하다고 본 조치는 아닌가요?", hint: "답을 정하기 어려우면 고치지 말고 의심한 점을 남겨 사람 확인으로 넘겨 주세요." },
  { id: "tone", text: "개인을 탓하는 표현 없이, 그때 상황에서 그럴듯했던 이유로 설명했나요?", hint: "노란 경고에 비난 표현이 뜨면 먼저 확인해요." },
  { id: "role", text: "이 직무(운전원·정비원·기타)가 실제로 판단하는 장면인가요?", hint: "직무와 맞지 않으면 반려 사유에 적어 주세요." },
  { id: "policy", text: "AI 교차 검수 판정이 통과인가요?", hint: "판정은 저장소의 content/crosscheck/<사건>.json에 있어요. 화면의 \"AI 검수\" 배지와는 달라요. 통과한 것만 게시해요. 사람 확인 필요 판정은 전문가 검수 전까지 게시하지 않고, 학습자 화면에는 \"AI 교차 검수 · 전문가 미검수\"로 보여요." },
];

/** 사건 분석(구조화) 검수 화면 체크리스트 */
export const STRUCTURE_CHECKLIST: readonly GuideItem[] = [
  { id: "numbers", text: "타임라인의 시각·수치·기기번호가 원문과 같나요?", hint: "항목의 근거 쪽을 눌러 왼쪽 원문과 하나씩 맞춰 보세요." },
  { id: "citation", text: "타임라인·원인마다 근거 쪽이 있고 내용과 맞나요?", hint: "근거 쪽이 없는 항목은 노란 경고로 보여요." },
  { id: "source", text: "조치·교훈이 원문에 있는 내용인가요?", hint: "조치와 교훈에는 근거 쪽 칸과 경고가 없어요. 왼쪽 원문에서 직접 찾아 확인해요." },
  { id: "tone", text: "개인을 탓하는 표현 없이 설비·절차·조직 요인으로 적혔나요?", hint: "표현만 고치면 되는 경우가 많아요." },
  { id: "scope", text: "원문에 없는 내용을 더하지 않았나요?", hint: "AI가 추정한 내용은 빼거나 근거를 붙여 주세요." },
];

export type ChecklistKind = "scenario" | "structure";

export function checklistFor(kind: ChecklistKind): readonly GuideItem[] {
  return kind === "scenario" ? SCENARIO_CHECKLIST : STRUCTURE_CHECKLIST;
}

/** 게시·반려·내리기 흐름 설명 (/admin 첫 사용 안내) */
export const FLOW_STEPS: readonly { id: string; title: string; text: string }[] = [
  { id: "open", title: "열기", text: "검수 메뉴에서 대기 중인 시나리오나 사건 분석을 골라요. 왼쪽에 원문, 오른쪽에 AI가 만든 내용이 보여요." },
  { id: "check", title: "대조하기", text: "상세 화면 위의 \"검수 체크리스트\"를 펼쳐 하나씩 확인해요. 틀린 곳은 칸마다 [고치기]로 바로 고칠 수 있어요." },
  { id: "publish", title: "시나리오 게시", text: "AI 교차 검수를 통과했고 체크리스트에 걸리는 것이 없을 때만 게시해요. 게시하면 학습자에게 \"AI 교차 검수 · 전문가 미검수\"로 보여요." },
  { id: "reject", title: "시나리오 반려", text: "고칠 곳이 있거나 사람 확인 필요 판정이면 게시하지 말고, 이유를 적어 반려해요. 사람 확인 필요는 전문가 검수 전까지 게시하지 않아요." },
  { id: "structure", title: "사건 분석은 이렇게", text: "사건 분석에는 반려가 없어요. 틀린 곳은 [고치기]로 고치고, 맞지 않으면 게시하지 않고 둬요. 게시하면 학습자에게 사람 검수를 거친 것으로 보이니, 원문과 직접 대조한 뒤에만 게시해요." },
  { id: "unpublish", title: "내리기", text: "게시한 뒤 잘못이 보이면 게시 내리기로 학습자 화면에서 바로 빼요. 이력은 검수 이력에 남아요." },
];

export const ADMIN_GUIDE_SEEN_KEY = "opis-edu:admin-guide-seen:v1";

type KeyValueStore = Pick<Storage, "getItem" | "setItem">;

export function readAdminGuideSeen(storage: KeyValueStore | null): boolean {
  try {
    return storage?.getItem(ADMIN_GUIDE_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeAdminGuideSeen(storage: KeyValueStore | null): void {
  try {
    storage?.setItem(ADMIN_GUIDE_SEEN_KEY, "1");
  } catch {
    // 저장 실패 시 다음 방문에 한 번 더 보일 뿐이다
  }
}
