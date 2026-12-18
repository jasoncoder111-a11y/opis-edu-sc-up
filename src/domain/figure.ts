/** 보고서 그림 (TRD figures). 화면은 서명 URL을 받은 이 형태만 안다. */
export interface EventFigure {
  id: string;
  page: number | null;
  figureNo: string | null;
  caption: string | null;
  /** img 대체 텍스트. AI 대체 텍스트(ai_description)는 게시·검수된 그림에서만 쓴다 (figureAlt) */
  alt: string;
  url: string;
  rotation: 0 | 90 | 180 | 270;
  /** 사람 검수를 통과했는지. false면 SampleLabel을 보여준다. */
  reviewed: boolean;
}

export interface FigureRow {
  id: string;
  page: number | null;
  figure_no: string | null;
  caption: string | null;
  storage_path: string;
  rotation: number | null;
  status: string;
  qa_status: string | null;
  /** AI 대체 텍스트 초안 (T2.10, pipeline/caption.py). 관리자가 보고 게시하기 전에는 학습자 화면에 쓰지 않는다 */
  ai_description?: string | null;
}

const ROTATIONS = [0, 90, 180, 270] as const;

/** DB 회전값을 0/90/180/270 중 하나로 (그 밖의 값은 0) */
export function toRotation(v: number | null): EventFigure["rotation"] {
  return (ROTATIONS as readonly number[]).includes(v ?? 0) ? ((v ?? 0) as EventFigure["rotation"]) : 0;
}

/**
 * 그림 대체 텍스트. AI가 쓴 대체 텍스트는 관리자가 /admin/figures에서 보고 게시(status=published, qa_status=passed)한
 * 그림에서만 쓰고, 그 밖에는 사람 캡션 → "보고서 N쪽 그림" 순으로 쓴다 (검수 전 AI 생성물 비노출).
 */
export function figureAlt(row: Pick<FigureRow, "page" | "caption" | "status" | "qa_status" | "ai_description">): string {
  const reviewed = row.status === "published" && row.qa_status === "passed";
  const ai = row.ai_description?.trim();
  if (reviewed && ai) return ai;
  return row.caption?.trim() || (row.page ? `보고서 ${row.page}쪽 그림` : "보고서 그림");
}

/** DB 행과 서명 URL을 화면용 그림으로 바꾼다. URL이 없는 행은 뺀다. 쪽 → 그림 경로 순. */
export function toEventFigures(rows: FigureRow[], urls: Map<string, string>): EventFigure[] {
  return rows
    .filter((r) => urls.has(r.storage_path))
    .sort((a, b) => (a.page ?? 0) - (b.page ?? 0) || a.storage_path.localeCompare(b.storage_path))
    .map((r) => ({
      id: r.id,
      page: r.page,
      figureNo: r.figure_no,
      caption: r.caption,
      alt: figureAlt(r),
      url: urls.get(r.storage_path)!,
      rotation: toRotation(r.rotation),
      reviewed: r.status === "published" && r.qa_status === "passed",
    }));
}
