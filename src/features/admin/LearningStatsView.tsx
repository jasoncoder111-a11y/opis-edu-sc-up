import { learningStats } from "@/composition.server";
import {
  LEARNING_STATS_MIN_SAMPLE,
  learningStatsSummary,
  pctText,
  SIGNAL_LABEL,
  type ScenarioStat,
} from "@/domain/learningStats";
import { JOB_MODE_LABEL } from "@/domain/scenarioReview";
import { ButtonLink, Card, Chip, formatDate } from "@/features/ui";

/**
 * 학습 통계 (T6.7, 05_UXUI 5.9). 읽기 전용, 관리자만. 세션을 읽으므로 Suspense 안에서 쓴다.
 * 숫자는 모두 DB 함수(admin_learning_stats)의 집계다. 사람별 기록·신고 글은 보이지 않는다.
 */
export async function LearningStatsView() {
  if (!learningStats) {
    return (
      <Card>
        <p className="text-ink-sub">관리자 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
      </Card>
    );
  }
  const stats = await learningStats.load();
  if (!stats) {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">관리자만 볼 수 있는 화면이에요. 관리자 계정으로 로그인해 주세요.</p>
        <ButtonLink href="/login?next=/admin/stats">로그인</ButtonLink>
      </Card>
    );
  }
  const sum = learningStatsSummary(stats);

  return (
    <div className="space-y-4">
      <Card>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Summary label="게시 시나리오" value={sum.scenarios} />
          <Summary label="장면 신고" value={sum.reports} />
          <Summary label="신호 있는 장면" value={sum.signalScenes} />
          <Summary label="재검토 대기 장면" value={sum.flaggedScenes} />
        </dl>
        <p className="mt-3 text-caption text-ink-sub">
          장면마다 사람별 첫 선택만 셉니다(다시 풀기 제외). 응답이 {LEARNING_STATS_MIN_SAMPLE}명 미만이면 비율을 보이지 않아요.
          신호(정답률 10% 미만·95% 초과, 신고 3건 이상)가 있는 장면은 주 1회 재검토 대기로 등록돼요.
        </p>
      </Card>
      {stats.length === 0 ? (
        <Card>
          <p className="text-ink-sub">아직 게시된 시나리오가 없어요.</p>
        </Card>
      ) : (
        stats.map((s) => <ScenarioCard key={s.scenarioId} stat={s} />)
      )}
    </div>
  );
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dt className="text-caption text-ink-sub">{label}</dt>
      <dd className="text-title">{value}</dd>
    </div>
  );
}

function ScenarioCard({ stat: s }: { stat: ScenarioStat }) {
  return (
    <Card>
      <h2 className="font-semibold">{s.title}</h2>
      <p className="mb-2 flex flex-wrap items-center gap-1.5 text-caption text-ink-sub">
        <span>
          {formatDate(s.eventDate)} · {s.eventUnit}
        </span>
        <Chip>{JOB_MODE_LABEL[s.jobMode] ?? s.jobMode}</Chip>
      </p>
      <p className="mb-3 text-caption">
        완료율 <strong>{pctText(s.completionPct)}</strong>
        <span className="text-ink-sub">
          {" "}
          · 완료 {s.completed}명 / 시작 {s.started}명 · 신고 {s.reports}건
        </span>
      </p>
      <div className="overflow-x-auto">
        <table aria-label={`${s.title} 장면별 통계`} className="w-full text-left text-caption">
          <thead className="text-ink-sub">
            <tr className="border-b border-line">
              <th scope="col" className="py-2 pr-3 font-normal">장면</th>
              <th scope="col" className="py-2 pr-3 font-normal">응답</th>
              <th scope="col" className="py-2 pr-3 font-normal">최선 선택</th>
              <th scope="col" className="py-2 pr-3 font-normal">신고</th>
              <th scope="col" className="py-2 font-normal">신호</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {s.scenes.map((c) => (
              <tr key={c.sceneId}>
                <td className="whitespace-nowrap py-2 pr-3">{c.seq}</td>
                <td className="whitespace-nowrap py-2 pr-3">{c.learners}명</td>
                <td className="whitespace-nowrap py-2 pr-3">{pctText(c.bestPct)}</td>
                <td className="whitespace-nowrap py-2 pr-3">{c.reports}건</td>
                <td className="py-2">
                  <span className="flex flex-wrap gap-1">
                    {c.signals.map((k) => (
                      <Chip key={k} tone="caution">
                        {SIGNAL_LABEL[k]}
                      </Chip>
                    ))}
                    {c.flagged && <Chip tone="caution">재검토 대기</Chip>}
                    {c.signals.length === 0 && !c.flagged && <span className="text-ink-sub">-</span>}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
