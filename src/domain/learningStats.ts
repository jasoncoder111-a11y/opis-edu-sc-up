/**
 * 학습 통계 (T6.7, 05_UXUI 5.9 "통계(P2): 완료율, 장면 정답률, 신고 현황", 04_TRD 6-1절 학습자 신호). 순수 함수.
 * 집계·최소 표본·신호 판정은 DB 함수 admin_learning_stats(마이그레이션 032)가 한다. 여기서는 행을 화면 모양으로 묶기만 한다.
 */
import type { JobMode } from "./scenario";

/** 응답(시작)이 이 수 미만이면 비율을 보이지 않는다 (DB와 같은 값, 028 동료 통계와 같음) */
export const LEARNING_STATS_MIN_SAMPLE = 5;

/** low_best 최선 선택 10% 미만 · high_best 95% 초과 · reports 신고 3건 이상 (04_TRD 6-1절) */
export type LearningSignal = "low_best" | "high_best" | "reports";

export const SIGNAL_LABEL: Record<LearningSignal, string> = {
  low_best: "정답률 10% 미만",
  high_best: "정답률 95% 초과",
  reports: "신고 3건 이상",
};

export interface SceneStat {
  sceneId: string;
  seq: number;
  /** 장면에 첫 응답한 사람 수 */
  learners: number;
  /** 첫 응답 중 최선 선택 비율(%). 응답 5명 미만이면 null */
  bestPct: number | null;
  reports: number;
  signals: LearningSignal[];
  /** 재검토 대기(scenes.qa_status = needs_attention) */
  flagged: boolean;
}

export interface ScenarioStat {
  scenarioId: string;
  title: string;
  jobMode: JobMode;
  eventFolder: string | null;
  eventDate: string;
  eventUnit: string;
  /** 한 장면이라도 답한 사람 */
  started: number;
  /** 게시 장면 모두에 답한 사람 */
  completed: number;
  /** 완료율(%). 시작 5명 미만이면 null */
  completionPct: number | null;
  reports: number;
  scenes: SceneStat[];
}

const SIGNALS = Object.keys(SIGNAL_LABEL) as LearningSignal[];

function int(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function pct(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100 ? v : null;
}

/** DB 행(시나리오 열이 장면마다 반복) → 시나리오별 묶음. 순서는 DB 순서(사건 최신순·장면 순서) 그대로 */
export function groupLearningStats(rows: Record<string, unknown>[]): ScenarioStat[] {
  const byId = new Map<string, ScenarioStat>();
  for (const r of rows) {
    const id = String(r.scenario_id ?? "");
    let s = byId.get(id);
    if (!s) {
      s = {
        scenarioId: id,
        title: String(r.scenario_title ?? ""),
        jobMode: r.job_mode as JobMode,
        eventFolder: typeof r.event_folder === "string" ? r.event_folder : null,
        eventDate: String(r.event_date ?? ""),
        eventUnit: String(r.event_unit ?? ""),
        started: int(r.started),
        completed: int(r.completed),
        completionPct: pct(r.completion_pct),
        reports: 0,
        scenes: [],
      };
      byId.set(id, s);
    }
    const signals = Array.isArray(r.signals)
      ? SIGNALS.filter((k) => (r.signals as unknown[]).includes(k))
      : [];
    const scene: SceneStat = {
      sceneId: String(r.scene_id ?? ""),
      seq: int(r.scene_seq),
      learners: int(r.learners),
      bestPct: pct(r.best_pct),
      reports: int(r.reports),
      signals,
      flagged: r.flagged === true,
    };
    s.scenes.push(scene);
    s.reports += scene.reports;
  }
  return [...byId.values()];
}

export interface LearningStatsSummary {
  scenarios: number;
  reports: number;
  /** 신호가 있는 장면 */
  signalScenes: number;
  /** 재검토 대기 장면 */
  flaggedScenes: number;
}

export function learningStatsSummary(stats: ScenarioStat[]): LearningStatsSummary {
  const scenes = stats.flatMap((s) => s.scenes);
  return {
    scenarios: stats.length,
    reports: scenes.reduce((n, s) => n + s.reports, 0),
    signalScenes: scenes.filter((s) => s.signals.length > 0).length,
    flaggedScenes: scenes.filter((s) => s.flagged).length,
  };
}

/** "67%" 또는 표본 부족 안내 */
export function pctText(value: number | null): string {
  return value === null ? `— (${LEARNING_STATS_MIN_SAMPLE}명 미만)` : `${value}%`;
}
