/** AI 출처 기록 (04_TRD 2-2 ai_provenance, 05_UXUI 7-1 ⓘ 패널). 순수 함수만. */
import type { Citation } from "./scenario";
import { toScores } from "./scenarioReview";

export interface SourceRef {
  document: Citation["document"];
  page: number;
}

/** ⓘ 패널에 쓰는 값만 (모델명, 생성일, 근거 문서·쪽, 검수루프 점수) */
export interface Provenance {
  model: string | null;
  modelsUsed: string[];
  /** ISO 시각 */
  generatedAt: string | null;
  sourceRefs: SourceRef[];
  qaIterations: number;
  qaScores: Record<string, number> | null;
  /** Claude 직접 작성(profile_name 'authored'): 평가 모델 없이 규칙 검사만 통과 */
  authored: boolean;
}

export const SOURCE_DOC_LABEL: Record<SourceRef["document"], string> = { investigation: "조사보고서", grade: "등급평가" };

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

/** jsonb source_refs → 문서·쪽 목록 (중복 제거, 조사보고서 먼저·쪽 순) */
export function toSourceRefs(v: unknown): SourceRef[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: SourceRef[] = [];
  for (const r of v) {
    if (!r || typeof r !== "object") continue;
    const { document, page } = r as Record<string, unknown>;
    if ((document !== "investigation" && document !== "grade") || !Number.isInteger(page) || (page as number) < 1) continue;
    const key = `${document}:${page}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ document, page: page as number });
  }
  const order = { investigation: 0, grade: 1 };
  return out.sort((a, b) => order[a.document] - order[b.document] || a.page - b.page);
}

/** ai_provenance 행 → 화면용. 행이 아니면 null */
export function toProvenance(row: unknown): Provenance | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  const model = text(r.model);
  const generatedAt = text(r.generated_at);
  return {
    model,
    modelsUsed: Array.isArray(r.models_used)
      ? [...new Set(r.models_used.map(text).filter((m): m is string => m !== null && m !== model))]
      : [],
    generatedAt: generatedAt && !Number.isNaN(Date.parse(generatedAt)) ? generatedAt : null,
    sourceRefs: toSourceRefs(r.source_refs),
    qaIterations: typeof r.qa_iterations === "number" && r.qa_iterations > 0 ? r.qa_iterations : 0,
    qaScores: toScores(r.qa_scores),
    authored: r.profile_name === "authored",
  };
}

/** ISO 시각 → 서울 날짜 "YYYY.MM.DD" */
export function seoulDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t + 9 * 3600_000).toISOString().slice(0, 10).replaceAll("-", ".");
}

/** 근거 문서 종류 → 저장소 원문 파일 (사건 폴더의 files 중) */
export function sourceFile(files: readonly string[], document: SourceRef["document"]): string | undefined {
  return files.find((f) => f.endsWith(".pdf") && f.includes("조사보고서") === (document === "investigation"));
}
