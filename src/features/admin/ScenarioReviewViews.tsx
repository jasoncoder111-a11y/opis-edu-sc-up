import Link from "next/link";
import rubrics from "../../../pipeline/rubrics.json";
import { scenarioReview } from "@/composition.server";
import type { ContentStatus } from "@/domain/event";
import type { Citation } from "@/domain/scenario";
import {
  APPROVALS_REQUIRED,
  belowCount,
  JOB_MODE_LABEL,
  parseScenarioId,
  parseScenarioListStatus,
  QA_BADGE_LABEL,
  qaBadge,
  type QaBadge,
  REVIEW_STATUS_LABEL,
  REVIEW_STATUSES,
  reviewActions,
  scenarioDetailHref,
  scenarioReviewHref,
  scoreCells,
  type ScoreCell,
} from "@/domain/scenarioReview";
import type { ReviewEventInfo, ScenarioReviewListItem } from "@/ports/scenarioReview";
import { ButtonLink, Card, Chip, formatDate } from "@/features/ui";
import { repoEvents } from "@/composition";
import { choiceWarnings, sceneWarnings } from "@/domain/contentEdit";
import { reportLinks } from "@/domain/reportViewer";
import type { ReviewChoice } from "@/ports/scenarioReview";
import { EditableField } from "./EditableField";
import { EditWarnings } from "./EditWarnings";
import { ReviewHistoryList } from "./ReviewHistoryList";
import { CitationJump, ReportSplit } from "./ReportViewer";
import { ScenarioReviewActions } from "./ScenarioReviewActions";

/** 시나리오 루브릭 (pipeline/rubrics.json: 파이프라인과 같은 통과선) */
const RUBRIC = rubrics.scenario as Record<string, { label: string; min: number }>;

const STATUS_TONE: Record<ContentStatus, "neutral" | "caution" | "xp"> = { draft: "neutral", review: "caution", published: "xp" };
const QA_TONE: Record<QaBadge, "neutral" | "caution" | "xp" | "rare"> = {
  pending: "neutral",
  needs_attention: "caution",
  passed: "xp",
  authored: "rare",
};
const DOC_LABEL: Record<Citation["document"], string> = { investigation: "조사보고서", grade: "등급평가" };

function eventLabel(e: ReviewEventInfo): string {
  return [e.eventDate ? formatDate(e.eventDate) : null, e.unit, "·", e.title].filter(Boolean).join(" ");
}

/** 선택지의 글 칸: DB 열 · 화면 이름 · 값 키 */
const CHOICE_TEXT_FIELDS = [
  ["outcome_text", "실제로는", "outcomeText"],
  ["why_plausible", "왜 그럴듯했나", "whyPlausible"],
  ["missed_cues", "놓친 단서", "missedCues"],
  ["correct_action", "이렇게 하면", "correctAction"],
] as const satisfies readonly (readonly [string, string, keyof ReviewChoice])[];

function citationText(c: Citation): string {
  return [DOC_LABEL[c.document], c.section, c.page ? `${c.page}쪽` : null].filter(Boolean).join(" ");
}

function NotConnected() {
  return (
    <Card>
      <p className="text-ink-sub">검수 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
    </Card>
  );
}

function StaffOnly({ next }: { next: string }) {
  return (
    <Card>
      <p className="mb-3 text-ink-sub">검수자·관리자만 볼 수 있는 화면이에요. 검수자 계정으로 로그인해 주세요.</p>
      <ButtonLink href={`/login?next=${encodeURIComponent(next)}`}>로그인</ButtonLink>
    </Card>
  );
}

function Scores({ cells }: { cells: ScoreCell[] }) {
  return (
    <ul aria-label="평가 점수" className="flex flex-wrap gap-1.5">
      {cells.map((c) => (
        <li key={c.key}>
          <Chip tone={c.ok ? "xp" : "caution"}>
            {c.label} {c.score ?? "-"}/{c.min}
          </Chip>
        </li>
      ))}
    </ul>
  );
}

function StatusChips({ item }: { item: Pick<ScenarioReviewListItem, "status" | "qaStatus" | "qaIterations" | "version" | "lastRun" | "approval"> }) {
  const badge = qaBadge(item.qaStatus, item.lastRun);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Chip tone={STATUS_TONE[item.status]}>{REVIEW_STATUS_LABEL[item.status]}</Chip>
      <Chip tone={QA_TONE[badge]}>
        {QA_BADGE_LABEL[badge]}
        {badge !== "authored" && item.qaIterations > 0 ? ` · ${item.qaIterations}회차` : ""}
      </Chip>
      {item.approval?.firstApproved && <Chip tone="grade">승인 1/{APPROVALS_REQUIRED}</Chip>}
      <Chip>v{item.version}</Chip>
    </span>
  );
}

type SearchParams = Record<string, string | string[] | undefined>;

/** /admin/scenarios: ?id=가 있으면 상세, 없으면 목록. 세션을 읽으므로 Suspense 안에서 쓴다. 스태프만 데이터를 본다. */
export async function ScenarioReviewView({ searchParams }: { searchParams: Promise<SearchParams> }) {
  if (!scenarioReview) return <NotConnected />;
  const params = await searchParams;
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  return rawId !== undefined ? <ScenarioReviewDetail rawId={rawId} /> : <ScenarioReviewList params={params} />;
}

/** 시나리오 검수 목록 (T6.3) */
async function ScenarioReviewList({ params }: { params: SearchParams }) {
  if (!scenarioReview) return <NotConnected />;
  const status = parseScenarioListStatus(params);
  const data = await scenarioReview.list(status);
  if (!data) return <StaffOnly next="/admin/scenarios" />;

  return (
    <div className="space-y-4">
      <nav aria-label="상태별 시나리오 수">
        <ul className="flex flex-wrap gap-2">
          {REVIEW_STATUSES.map((s) => (
            <li key={s}>
              <Link
                href={scenarioReviewHref(s)}
                aria-current={s === status ? "page" : undefined}
                className="inline-flex min-h-12 items-center"
              >
                <Chip tone={s === status ? "grade" : "neutral"}>
                  {REVIEW_STATUS_LABEL[s]} {data.counts[s]}
                </Chip>
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {data.items.length === 0 ? (
        <Card>
          <p className="text-ink-sub">
            {status === "review"
              ? "검수 대기 중인 시나리오가 없어요. 파이프라인 실행 후 적재되면 여기에 보여요."
              : "이 상태의 시나리오가 없어요."}
          </p>
        </Card>
      ) : (
        <ul aria-label="시나리오 목록" className="space-y-3">
          {data.items.map((item) => {
            const cells = scoreCells(item.lastRun?.scores ?? null, RUBRIC);
            const problems = item.lastRun?.ruleProblems.length ?? 0;
            const rejection = data.rejections.get(item.id);
            const below = item.lastRun?.scores ? belowCount(cells) : null;
            return (
              <li key={item.id}>
                <Link
                  href={scenarioDetailHref(item.id)}
                  className="block rounded-card border border-line bg-surface p-4 shadow-card hover:border-primary"
                >
                  <div className="md:flex md:items-start md:justify-between md:gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-caption text-ink-sub">{eventLabel(item.event)}</p>
                      <p className="font-semibold">
                        <span className="text-ink-sub">[{JOB_MODE_LABEL[item.jobMode]}]</span> {item.title}
                      </p>
                      <StatusChips item={item} />
                    </div>
                    <div className="mt-2 shrink-0 text-caption md:mt-0 md:text-right">
                      <p>
                        규칙 문제 <strong className={problems ? "text-red-700 dark:text-danger" : ""}>{problems}건</strong>
                        {" · "}
                        통과선 미달 <strong className={below ? "text-red-700 dark:text-danger" : ""}>{below === null ? "-" : `${below}항목`}</strong>
                      </p>
                      {item.lastRun?.scores ? (
                        <p className="mt-1 text-ink-sub">
                          마지막 점수 {cells.map((c) => `${c.score ?? "-"}`).join("·")}
                        </p>
                      ) : (
                        qaBadge(item.qaStatus, item.lastRun) === "authored" && <p className="mt-1 text-ink-sub">마지막 점수 —</p>
                      )}
                      {!item.event.published && <p className="mt-1 text-ink-sub">사건 게시 전</p>}
                    </div>
                  </div>
                  {rejection && (
                    <p className="mt-2 whitespace-pre-line break-words border-l-2 border-line pl-2 text-caption">
                      <strong>반려 사유</strong> · {formatDate(rejection.createdAt.slice(0, 10))}
                      {"\n"}
                      {rejection.comment}
                    </p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** 시나리오 검수 상세 (T6.3): 장면·선택지·근거·회차별 점수·평가 피드백·경고 + 게시/반려/내리기 */
async function ScenarioReviewDetail({ rawId }: { rawId: string }) {
  if (!scenarioReview) return <NotConnected />;
  const id = parseScenarioId(rawId);
  const d = id ? await scenarioReview.get(id) : undefined;
  if (d === null) return <StaffOnly next={id ? scenarioDetailHref(id) : "/admin/scenarios"} />;
  if (!d) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">시나리오를 찾을 수 없어요.</p>
        <ButtonLink variant="ghost" href="/admin/scenarios">
          목록으로
        </ButtonLink>
      </Card>
    );
  }
  const last = d.runs.at(-1);
  const authored = qaBadge(d.qaStatus, d.lastRun) === "authored";
  const lastCells = scoreCells(last?.scores ?? null, RUBRIC);
  const published = d.status === "published";

  return (
    <div className="space-y-4">
      <Link href={scenarioReviewHref(d.status)} className="text-caption text-ink-sub">
        ← {REVIEW_STATUS_LABEL[d.status]} 목록
      </Link>
      <Card>
        <p className="text-caption text-ink-sub">{eventLabel(d.event)}</p>
        <h2 className="mt-1 text-title">
          <span className="text-ink-sub">[{JOB_MODE_LABEL[d.jobMode]}]</span> {d.title}
        </h2>
        <div className="mt-2">
          <StatusChips item={d} />
        </div>
        {d.summary && <p className="mt-2">{d.summary}</p>}
        <p className="mt-2 text-caption text-ink-sub">
          난이도 {d.difficulty} · 장면 {d.scenes.length}개
          {d.reviewedAt ? ` · 사람 게시 ${formatDate(d.reviewedAt.slice(0, 10))}` : ""}
        </p>
        {!d.event.published && (
          <p className="mt-2 text-caption text-ink-sub">이 사건은 아직 게시 전이라, 시나리오를 게시해도 사건이 게시될 때 학습자에게 보여요.</p>
        )}
        {d.approval && !published && (
          <p className="mt-2 text-caption text-ink-sub">
            {!d.approval.firstApproved
              ? `서로 다른 검수자 ${APPROVALS_REQUIRED}명이 승인하면 게시돼요. 아직 승인이 없어요.`
              : d.approval.mine
                ? `내가 승인했어요 (1/${APPROVALS_REQUIRED}). 다른 검수자 1명이 더 승인하면 게시돼요.`
                : `다른 검수자가 승인했어요 (1/${APPROVALS_REQUIRED}). 승인하면 바로 게시돼요.`}{" "}
            내용을 고치면 앞선 승인은 무효가 돼요.
          </p>
        )}
        <div className="mt-3">
          <ScenarioReviewActions scenarioId={d.id} actions={reviewActions(d.status, d.approval)} approval={d.approval} />
        </div>
      </Card>

      <ReportSplit links={reportLinks(repoEvents.find((e) => e.id === d.event.sourceFolder))}>
        <div className="space-y-4">
        <section aria-label="장면" className="space-y-4">
          {d.scenes.map((scene) => (
            <Card key={scene.id}>
              <h3 className="font-semibold">
                장면 {scene.seq}
                {scene.clockLabel ? <span className="ml-2 text-caption tabular-nums text-ink-sub">{scene.clockLabel}</span> : null}
              </h3>
              <EditWarnings warnings={sceneWarnings(scene)} label={`장면 ${scene.seq} 경고`} />
              <div className="mt-1">
                <EditableField table="scenes" id={scene.id} column="narrative" value={scene.narrative} published={published}>
                  <p>{scene.narrative}</p>
                </EditableField>
              </div>
              <div className="mt-2">
                <EditableField table="scenes" id={scene.id} column="visible_info" value={scene.visibleInfo} published={published}>
                  {scene.visibleInfo.length > 0 ? (
                    <ul aria-label={`장면 ${scene.seq} 보이는 정보`} className="list-disc space-y-0.5 pl-5 text-caption text-ink-sub">
                      {scene.visibleInfo.map((v, i) => (
                        <li key={i}>{v}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-caption text-ink-sub">보이는 정보 없음</p>
                  )}
                </EditableField>
              </div>
              <div className="mt-2">
                <EditableField table="scenes" id={scene.id} column="question" value={scene.question} published={published}>
                  <p className="font-semibold">Q. {scene.question}</p>
                </EditableField>
              </div>
              <ol className="mt-2 space-y-2">
                {scene.choices.map((c) => (
                  <li key={c.id} className={`rounded-card border p-3 ${c.isBest ? "border-xp" : "border-line"}`}>
                    <EditableField table="choices" id={c.id} column="label" value={c.label} published={published}>
                      <p className="font-semibold">
                        {c.isBest && <Chip tone="xp">최선</Chip>} {c.label}
                      </p>
                    </EditableField>
                    <EditWarnings warnings={choiceWarnings(c)} label={`선택지 ${c.label} 경고`} />
                    <dl className="mt-2 space-y-2 text-caption">
                      {CHOICE_TEXT_FIELDS.map(([column, label, key]) => (
                        <div key={column}>
                          <dt className="text-ink-sub">{label}</dt>
                          <dd>
                            <EditableField table="choices" id={c.id} column={column} value={c[key]} published={published}>
                              <span className="whitespace-pre-line">{c[key] ?? "-"}</span>
                            </EditableField>
                          </dd>
                        </div>
                      ))}
                      <div>
                        <dt className="text-ink-sub">근거 쪽</dt>
                        <dd>
                          <EditableField table="choices" id={c.id} column="citations" value={c.citations} published={published}>
                            {c.citations.length ? (
                              <ul aria-label="근거 쪽" className="flex flex-wrap gap-1.5">
                                {c.citations.map((ct, i) => (
                                  <li key={i}>
                                    <CitationJump doc={ct.document} page={ct.page}>
                                      {citationText(ct)}
                                    </CitationJump>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-amber-700 dark:text-amber-300">⚠ 인용 없음</span>
                            )}
                          </EditableField>
                        </dd>
                      </div>
                      <div>
                        <dt className="text-ink-sub">원문 발췌</dt>
                        <dd>
                          <EditableField table="choices" id={c.id} column="evidence" value={c.evidence} published={published}>
                            {c.evidence.length ? (
                              <ul className="space-y-1">
                                {c.evidence.map((e, i) => (
                                  <li key={i}>
                                    <blockquote className="border-l-2 border-line pl-2">“{e}”</blockquote>
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <span className="text-ink-sub">없음</span>
                            )}
                          </EditableField>
                        </dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ol>
            </Card>
          ))}
          {(d.causeChain.length > 0 || d.lessons.length > 0) && (
            <Card>
              <h3 className="font-semibold">원인 사슬 · 교훈</h3>
              <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-caption">
                {d.causeChain.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ol>
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-caption">
                {d.lessons.map((l, i) => (
                  <li key={i}>{l}</li>
                ))}
              </ul>
            </Card>
          )}
        </section>

        <section aria-label="AI 검수 기록" className="space-y-4">
          <Card>
            <h3 className="font-semibold">마지막 AI 평가</h3>
            {authored && (
              <p className="mt-1 font-semibold text-purple-700 dark:text-purple-300">평가 모델 없음 · 사람 검수 필요</p>
            )}
            {last ? (
              <div className="mt-2 space-y-2">
                {authored && !last.scores ? <p className="text-caption text-ink-sub">점수 —</p> : <Scores cells={lastCells} />}
                {last.feedback && <p className="whitespace-pre-line text-caption">{last.feedback}</p>}
              </div>
            ) : (
              <p className="mt-1 text-caption text-ink-sub">검수 기록이 없어요.</p>
            )}
          </Card>
          {last && (last.ruleProblems.length > 0 || last.warnings.length > 0) && (
            <Card>
              <h3 className="font-semibold">규칙 문제 · 경고</h3>
              {last.ruleProblems.length > 0 && (
                <ul aria-label="규칙 문제" className="mt-2 list-disc space-y-0.5 pl-5 text-caption text-red-700 dark:text-danger">
                  {last.ruleProblems.map((p, i) => (
                    <li key={i}>{p}</li>
                  ))}
                </ul>
              )}
              {last.warnings.length > 0 && (
                <ul aria-label="경고" className="mt-2 list-disc space-y-0.5 pl-5 text-caption">
                  {last.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {d.runs.length > 0 && (
            <Card>
              <h3 className="font-semibold">회차별 점수</h3>
              <ol className="mt-2 space-y-3">
                {d.runs.map((r) => (
                  <li key={r.iteration} className="space-y-1">
                    <p className="text-caption">
                      <strong>{r.iteration}회차</strong> {r.passed ? "통과" : "미통과"}
                      {r.ruleProblems.length > 0 ? ` · 규칙 문제 ${r.ruleProblems.length}건` : ""}
                    </p>
                    {r.scores ? (
                      <Scores cells={scoreCells(r.scores, RUBRIC)} />
                    ) : (
                      <p className="text-caption text-ink-sub">{r.passed ? "평가 모델 없음 (규칙 검사만 통과)" : "평가 전 (규칙 검사 실패)"}</p>
                    )}
                    <p className="text-caption text-ink-sub">
                      생성 {r.generatorModel ?? "-"} · 평가 {r.evaluatorModel ?? "-"}
                    </p>
                  </li>
                ))}
              </ol>
            </Card>
          )}
          <Card>
            <h3 className="font-semibold">검수 이력</h3>
            <ReviewHistoryList history={d.history} />
          </Card>
          {d.provenance && (
            <Card>
              <h3 className="font-semibold">출처</h3>
              <p className="mt-1 text-caption text-ink-sub">
                모델 {d.provenance.modelsUsed.join(", ") || d.provenance.model || "-"} · 생성 {formatDate(d.provenance.generatedAt.slice(0, 10))}
              </p>
            </Card>
          )}
        </section>
        </div>
      </ReportSplit>
    </div>
  );
}
