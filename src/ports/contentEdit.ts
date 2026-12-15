/** 검수 화면 내용 고치기 포트 (T6.3). 스태프만. DB 함수 edit_content가 RLS·상태 가드 아래에서 고치고 reviews에 기록한다. */
import type { EditTable, EditValue } from "@/domain/contentEdit";

/** changed=false: 같은 값이라 바뀐 것 없음. denied: 스태프 아님·로그인 전, invalid: 형식·목록 밖, missing: 없는 행, failed: 그 밖 */
export type ContentEditResult = { ok: true; changed: boolean } | { ok: false; reason: "denied" | "invalid" | "missing" | "failed" };

export interface ContentEditor {
  edit(table: EditTable, id: string, column: string, value: EditValue): Promise<ContentEditResult>;
}
