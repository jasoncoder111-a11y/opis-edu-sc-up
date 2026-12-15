import type { ContentStatus } from "@/domain/event";
import type { Citation, JobMode, QaStatus } from "@/domain/scenario";
import { toCitations } from "@/domain/scenarioRow";
import {
  latestRuns,
  REVIEW_STATUSES,
  toScores,
  toStringList,
  type QaRunSummary,
  type ReviewStatus,
} from "@/domain/scenarioReview";
import type {
  ReviewEventInfo,
  ReviewQaRun,
  ScenarioReviewAdmin,
  ScenarioReviewListItem,
  ScenarioReviewWriteResult,
} from "@/ports/scenarioReview";
import { staffSession } from "./adminSession";

interface EventRow {
  source_folder: string | null;
  event_date: string;
  unit: string;
  title: string;
  status: string;
}

interface ScenarioRow {
  id: string;
  title: string;
  job_mode: JobMode;
  version: number;
  status: ContentStatus;
  qa_status: QaStatus;
  qa_iterations: number;
  events: EventRow | null;
}

interface QaRunRow {
  target_id: string;
  iteration: number;
  scores: unknown;
  rule_problems: unknown;
  warnings: unknown;
  passed: boolean;
  details: unknown;
  evaluator_model: string | null;
  feedback?: string | null;
  generator_model?: string | null;
  created_at?: string;
}

const SCENARIO_COLUMNS = "id, title, job_mode, version, status, qa_status, qa_iterations, events(source_folder, event_date, unit, title, status)";
const RUN_COLUMNS = "target_id, iteration, scores, rule_problems, warnings, passed, details, evaluator_model";

function eventInfo(e: EventRow | null): ReviewEventInfo {
  return {
    sourceFolder: e?.source_folder ?? null,
    eventDate: e?.event_date ?? "",
    unit: e?.unit ?? "",
    title: e?.title ?? "(사건 없음)",
    published: e?.status === "published",
  };
}

/** qa_runs.details {generator_profile, ...} → 생성 프로필 이름 */
function generatorProfile(details: unknown): string | null {
  const v = details && typeof details === "object" ? (details as Record<string, unknown>).generator_profile : null;
  return typeof v === "string" ? v : null;
}

function runSummary(r: QaRunRow): QaRunSummary {
  return {
    iteration: r.iteration,
    scores: toScores(r.scores),
    ruleProblems: toStringList(r.rule_problems),
    warnings: toStringList(r.warnings),
    passed: r.passed,
    generatorProfile: generatorProfile(r.details),
    evaluatorModel: r.evaluator_model ?? null,
  };
}

function listItem(s: ScenarioRow, run: QaRunRow | undefined): ScenarioReviewListItem {
  return {
    id: s.id,
    title: s.title,
    jobMode: s.job_mode,
    version: s.version,
    status: s.status,
    qaStatus: s.qa_status,
    qaIterations: s.qa_iterations,
    event: eventInfo(s.events),
    lastRun: run ? runSummary(run) : null,
  };
}

const MODE_ORDER: Record<JobMode, number> = { operator: 0, maintenance: 1, other: 2 };

function writeResult(error: { code?: string } | null, data: unknown): ScenarioReviewWriteResult {
  if (!error && typeof data === "string") return { ok: true, status: data as ContentStatus };
  if (error?.code === "42501") return { ok: false, reason: "denied" };
  if (error?.code === "22023" || error?.code === "P0002") return { ok: false, reason: "invalid" };
  return { ok: false, reason: "failed" };
}

/** scenarios·scenes·choices·qa_runs·reviews 검수 (RLS: 스태프만 미게시 읽기·검수 쓰기). 스태프 세션으로만 읽고 쓴다. */
export const supabaseScenarioReview: ScenarioReviewAdmin = {
  async isStaff() {
    return (await staffSession()) !== null;
  },

  async list(status: ReviewStatus) {
    const s = await staffSession();
    if (!s) return null;
    const { supabase } = s;
    const count = (st: ReviewStatus) => supabase.from("scenarios").select("id", { count: "exact", head: true }).eq("status", st);
    const [listRes, ...countRes] = await Promise.all([
      supabase.from("scenarios").select(SCENARIO_COLUMNS).eq("status", status).limit(200),
      ...REVIEW_STATUSES.map(count),
    ]);
    if (listRes.error || countRes.some((r) => r.error)) throw new Error("시나리오 목록을 불러오지 못했어요");
    const rows = listRes.data as unknown as ScenarioRow[];

    let runs = new Map<string, QaRunRow>();
    if (rows.length > 0) {
      const { data, error } = await supabase
        .from("qa_runs")
        .select(RUN_COLUMNS)
        .eq("target_type", "scenario")
        .in("target_id", rows.map((r) => r.id));
      if (error) throw new Error("검수 기록을 불러오지 못했어요");
      runs = latestRuns((data as QaRunRow[]).map((r) => ({ ...r, targetId: r.target_id })));
    }

    const items = rows
      .map((r) => listItem(r, runs.get(r.id)))
      .sort(
        (a, b) =>
          b.event.eventDate.localeCompare(a.event.eventDate) ||
          MODE_ORDER[a.jobMode] - MODE_ORDER[b.jobMode] ||
          b.version - a.version,
      );
    return {
      status,
      counts: Object.fromEntries(REVIEW_STATUSES.map((st, i) => [st, countRes[i].count ?? 0])) as Record<ReviewStatus, number>,
      items,
    };
  },

  async get(id) {
    const s = await staffSession();
    if (!s) return null;
    const { supabase, userId } = s;
    const { data: row, error } = await supabase
      .from("scenarios")
      .select(
        `${SCENARIO_COLUMNS}, summary, difficulty, reviewed_at, cause_chain, lessons,
         scenes(id, seq, clock_label, narrative, question, visible_info,
           choices(id, seq, label, is_best, outcome_text, why_plausible, missed_cues, correct_action, citations, evidence))`,
      )
      .eq("id", id)
      .maybeSingle();
    if (error) throw new Error("시나리오를 불러오지 못했어요");
    if (!row) return undefined;

    const [runsRes, reviewsRes, provRes] = await Promise.all([
      supabase
        .from("qa_runs")
        .select(`${RUN_COLUMNS}, feedback, generator_model, created_at`)
        .eq("target_type", "scenario")
        .eq("target_id", id)
        .order("iteration", { ascending: true }),
      supabase
        .from("reviews")
        .select("decision, reason_code, comment, created_at, reviewer_id")
        .eq("target_type", "scenario")
        .eq("target_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("ai_provenance")
        .select("model, models_used, prompt_version, generated_at")
        .eq("target_type", "scenario")
        .eq("target_id", id)
        .order("generated_at", { ascending: false })
        .limit(1),
    ]);
    if (runsRes.error || reviewsRes.error || provRes.error) throw new Error("검수 기록을 불러오지 못했어요");

    const r = row as unknown as ScenarioRow & {
      summary: string | null;
      difficulty: number;
      reviewed_at: string | null;
      cause_chain: string[] | null;
      lessons: string[] | null;
      scenes: {
        id: string;
        seq: number;
        clock_label: string | null;
        narrative: string;
        question: string;
        visible_info: unknown;
        choices: {
          id: string;
          seq: number;
          label: string;
          is_best: boolean;
          outcome_text: string | null;
          why_plausible: string | null;
          missed_cues: string | null;
          correct_action: string | null;
          citations: unknown;
          evidence: string[] | null;
        }[];
      }[];
    };
    const runs: ReviewQaRun[] = (runsRes.data as QaRunRow[]).map((q) => ({
      ...runSummary(q),
      feedback: q.feedback ?? null,
      generatorModel: q.generator_model ?? null,
      createdAt: q.created_at ?? "",
    }));
    const prov = (provRes.data ?? [])[0] as
      | { model: string | null; models_used: string[] | null; prompt_version: string | null; generated_at: string }
      | undefined;

    return {
      ...listItem(r, runsRes.data.length ? (runsRes.data[runsRes.data.length - 1] as QaRunRow) : undefined),
      summary: r.summary,
      difficulty: r.difficulty,
      reviewedAt: r.reviewed_at,
      causeChain: r.cause_chain ?? [],
      lessons: r.lessons ?? [],
      scenes: [...(r.scenes ?? [])]
        .sort((a, b) => a.seq - b.seq)
        .map((sc) => ({
          id: sc.id,
          seq: sc.seq,
          clockLabel: sc.clock_label,
          narrative: sc.narrative,
          question: sc.question,
          visibleInfo: toStringList(sc.visible_info),
          choices: [...(sc.choices ?? [])]
            .sort((a, b) => a.seq - b.seq)
            .map((c) => ({
              id: c.id,
              label: c.label,
              isBest: c.is_best,
              outcomeText: c.outcome_text,
              whyPlausible: c.why_plausible,
              missedCues: c.missed_cues,
              correctAction: c.correct_action,
              citations: toCitations(c.citations) as Citation[],
              evidence: c.evidence ?? [],
            })),
        })),
      runs,
      history: (
        reviewsRes.data as { decision: string; reason_code: string | null; comment: string | null; created_at: string; reviewer_id: string }[]
      ).map((h) => ({
        decision: h.decision,
        reasonCode: h.reason_code,
        comment: h.comment,
        createdAt: h.created_at,
        mine: h.reviewer_id === userId,
      })),
      provenance: prov
        ? { model: prov.model, modelsUsed: prov.models_used ?? [], promptVersion: prov.prompt_version, generatedAt: prov.generated_at }
        : null,
    };
  },

  async act(id, action, note) {
    const s = await staffSession();
    if (!s) return { ok: false, reason: "denied" };
    const { data, error } = await s.supabase.rpc("review_scenario", { p_scenario_id: id, p_action: action, p_note: note });
    return writeResult(error, data);
  },
};
