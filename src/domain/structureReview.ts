/** 사건 구조화 내용(타임라인·원인·조치·교훈) 검수·게시 규칙 (T6.3 일부, 순수 함수). */
export const STRUCTURE_TABLES = ["timeline_items", "causes", "actions", "lessons"] as const;
export type StructureTable = (typeof STRUCTURE_TABLES)[number];

export interface StructureCounts {
  /** 게시 전(초안·검수 대기) 행 수 */
  pending: number;
  published: number;
}

/** 표별 (event_id, status) 행 → 사건별 개수 */
export function tallyByEvent(rows: readonly unknown[]): Map<string, StructureCounts> {
  const out = new Map<string, StructureCounts>();
  for (const r of rows) {
    if (typeof r !== "object" || r === null) continue;
    const { event_id: id, status } = r as Record<string, unknown>;
    if (typeof id !== "string") continue;
    const c = out.get(id) ?? { pending: 0, published: 0 };
    if (status === "published") c.published += 1;
    else c.pending += 1;
    out.set(id, c);
  }
  return out;
}

export type StructureAction = "publish" | "unpublish";

export function parseStructureAction(raw: unknown): StructureAction | null {
  return raw === "publish" || raw === "unpublish" ? raw : null;
}

/** 액션이 바꾸는 상태: 게시는 게시 전 행 전부를, 내리기는 게시된 행 전부를 검수 대기로 */
export function structureTransition(action: StructureAction): { from: string[]; to: string; decision: "approve" | "unpublish" } {
  return action === "publish"
    ? { from: ["draft", "review"], to: "published", decision: "approve" }
    : { from: ["published"], to: "review", decision: "unpublish" };
}

export function structureReviewHref(eventId?: string): string {
  return eventId ? `/admin/structure?event=${encodeURIComponent(eventId)}` : "/admin/structure";
}
