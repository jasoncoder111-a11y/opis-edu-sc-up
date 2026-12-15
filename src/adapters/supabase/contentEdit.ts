import type { ContentEditor } from "@/ports/contentEdit";
import { staffSession } from "./adminSession";

/** 내용 한 칸 고치기 + reviews 'edit' 기록을 DB 함수 edit_content(023) 한 번으로 (모두 되거나 아무것도 안 됨) */
export const supabaseContentEditor: ContentEditor = {
  async edit(table, id, column, value) {
    const s = await staffSession();
    if (!s) return { ok: false, reason: "denied" };
    const { data, error } = await s.supabase.rpc("edit_content", { p_table: table, p_id: id, p_column: column, p_value: value });
    if (!error && typeof data === "boolean") return { ok: true, changed: data };
    if (error?.code === "42501") return { ok: false, reason: "denied" };
    if (error?.code === "P0002") return { ok: false, reason: "missing" };
    // 22023 목록 밖, 22P02·23502 등 형식 오류
    if (error?.code === "22023" || error?.code?.startsWith("22") || error?.code === "23502") return { ok: false, reason: "invalid" };
    // 023이 아직 적용되지 않은 DB(PGRST202: 함수 없음)도 failed → 아무것도 바뀌지 않는다
    return { ok: false, reason: "failed" };
  },
};
