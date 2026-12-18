import type { ReactNode } from "react";
import { aiSettingsSummary, aiUsageReader } from "@/composition.server";
import {
  cacheHitTotals,
  callsPerDay,
  callTotals,
  fillRagDays,
  formatCount,
  formatOrDash,
  formatSeoulTime,
  isEmptyUsage,
  limitBuckets,
  purposeName,
  type AiCallTotal,
  type AiUsageSnapshot,
} from "@/domain/aiUsage";
import { RAG_DAILY_LIMIT } from "@/domain/rag";
import { ButtonLink, Card, formatDate } from "@/features/ui";

/**
 * AI 호출 로그·한도 대시보드 (T6.5, PRD F-AI-05, 04_TRD 8절). 읽기만 한다. 관리자만 데이터를 본다.
 * 값은 DB 함수 admin_ai_usage(030)가 모아 센 것뿐 — 사용자·질문·답변은 없다. 설정은 모델 ID와 "설정됨/미설정"만 (키 값 없음).
 * 세션을 읽으므로 Suspense 안에서 쓴다.
 */
export async function AiUsageView() {
  if (!aiUsageReader) {
    return (
      <Card>
        <p className="text-ink-sub">관리자 기능은 서버(Supabase) 연결 후에 열려요. 지금은 체험(로컬) 모드예요.</p>
      </Card>
    );
  }
  const loaded = await aiUsageReader.load();
  if (loaded.status === "denied") {
    return (
      <Card>
        <p className="mb-3 text-ink-sub">관리자만 볼 수 있는 화면이에요. 관리자 계정으로 로그인해 주세요.</p>
        <ButtonLink href="/login?next=/admin/ai-usage">로그인</ButtonLink>
      </Card>
    );
  }
  const settings = aiSettingsSummary();

  return (
    <div className="space-y-4">
      <SettingsCard settings={settings} />
      {loaded.status === "notReady" ? (
        <Card>
          <p className="text-ink-sub">사용량 집계 함수가 아직 DB에 없어요 (마이그레이션 030 적용 후 보여요).</p>
        </Card>
      ) : (
        <UsageCards usage={loaded.usage} />
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
      <dt className="text-ink-sub">{label}</dt>
      <dd className="break-all">{children}</dd>
    </div>
  );
}

const UNSET = "미설정";

function SettingsCard({ settings }: { settings: ReturnType<typeof aiSettingsSummary> }) {
  return (
    <Card>
      <h2 className="mb-1 font-semibold">설정된 한도·모델</h2>
      <p className="mb-2 text-caption text-ink-sub">AI 조사관(RAG)은 서버 환경변수를 써요. 키 값은 보이지 않고 설정 여부만 보여요.</p>
      <dl className="divide-y divide-line text-caption">
        <Row label="사용자당 하루 한도">{RAG_DAILY_LIMIT}회 (같은 질문은 저장된 답을 다시 써서 세지 않음)</Row>
        <Row label="답변 모델 (RAG_MODEL)">{settings.model ?? UNSET}</Row>
        <Row label="대체 답변 모델 (RAG_FALLBACK_MODEL)">{settings.fallbackModel ?? UNSET}</Row>
        <Row label="임베딩 모델 (고정)">{settings.embeddingModel}</Row>
        <Row label="OpenRouter 키">{settings.apiKeySet ? "설정됨" : UNSET}</Row>
        <Row label="답변 캐시용 서버 키">{settings.cacheKeySet ? "설정됨" : `${UNSET} (캐시 없이 답해요)`}</Row>
      </dl>
    </Card>
  );
}

function UsageCards({ usage }: { usage: AiUsageSnapshot }) {
  const ragDays = fillRagDays(usage.today, usage.ragDays);
  const buckets = limitBuckets(usage.ragTodayCounts);
  const { byPurpose, all } = callTotals(usage.callDays);
  const perDay = callsPerDay(usage.today, usage.callDays);
  const empty = isEmptyUsage(usage);
  const cache = usage.cacheDays ? cacheHitTotals(usage.cacheDays) : null;

  return (
    <>
      <p className="text-caption text-ink-sub">
        최근 7일 ({formatDate(ragDays[0]?.day ?? usage.today)} ~ {formatDate(usage.today)}, 서울 기준) · 사람별 값은 없고 모아 센 값만 보여요.
      </p>
      {empty && (
        <Card>
          <p className="text-ink-sub">최근 7일 동안 기록된 AI 사용이 없어요.</p>
        </Card>
      )}

      <Card>
        <h2 className="mb-1 font-semibold">AI 조사관 하루 한도 사용</h2>
        <p className="mb-3 text-caption text-ink-sub">한도를 쓴 질문만 세요 (저장된 답으로 바로 답한 질문은 빠져요).</p>
        <div className="overflow-x-auto">
          <table aria-label="날짜별 AI 조사관 질문 수" className="w-full text-left text-caption">
            <thead className="text-ink-sub">
              <tr className="border-b border-line">
                <th scope="col" className="py-2 pr-3 font-normal">날짜</th>
                <th scope="col" className="py-2 pr-3 text-right font-normal">질문</th>
                <th scope="col" className="py-2 pr-3 text-right font-normal">물어본 사람</th>
                <th scope="col" className="py-2 text-right font-normal">한도 다 쓴 사람</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {ragDays.map((d) => (
                <tr key={d.day}>
                  <td className="whitespace-nowrap py-2 pr-3">{formatDate(d.day)}{d.day === usage.today && " (오늘)"}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatCount(d.calls)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{formatCount(d.users)}</td>
                  <td className="py-2 text-right tabular-nums">{formatCount(d.atLimit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3 className="mb-1 mt-4 text-caption font-semibold">오늘 사람별 사용 횟수 (사람 수)</h3>
        <dl className="divide-y divide-line text-caption">
          {buckets.map((b) => (
            <Row key={b.label} label={b.label}>
              <span className="tabular-nums">{formatCount(b.users)}명</span>
            </Row>
          ))}
        </dl>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">답변 캐시</h2>
        <p className="mb-2 text-caption text-ink-sub">
          {cache
            ? "적중률은 최근 7일 동안 저장된 답을 찾아본 질문 중 바로 답한 비율이에요. 서버 키가 없어 캐시 없이 답한 질문은 세지 않아요."
            : "적중 기록 표가 아직 DB에 없어 적중률은 볼 수 없어요 (마이그레이션 034 적용 후 보여요). 저장된 답 수만 보여요."}
        </p>
        <dl className="divide-y divide-line text-caption">
          {cache && (
            <>
              <Row label="적중률 (7일)">
                <span className="tabular-nums">{formatOrDash(cache.hitRate, "%")}</span>
              </Row>
              <Row label="저장된 답으로 답함 / 새로 답함">
                <span className="tabular-nums">
                  {formatCount(cache.hits)}회 / {formatCount(cache.misses)}회
                </span>
              </Row>
            </>
          )}
          <Row label="저장된 답">
            <span className="tabular-nums">{formatCount(usage.cacheEntries)}개</span>
          </Row>
          <Row label="최근 7일 새로 저장">
            <span className="tabular-nums">{formatCount(usage.cacheNew7d)}개</span>
          </Row>
        </dl>
      </Card>

      <Card>
        <h2 className="mb-1 font-semibold">AI 호출 기록</h2>
        <p className="mb-3 text-caption text-ink-sub">AI 조사관이 부른 모델 호출(질문 임베딩·답변)을 세요. 서버 키가 없으면 기록되지 않고, 사전 생성 파이프라인은 아직 기록하지 않아요. 성공률은 오류가 없는 호출의 비율이에요 (답은 왔지만 인용 검증에 떨어진 호출 bad_citation도 오류로 세요).</p>
        {all.calls === 0 ? (
          <p className="text-caption text-ink-sub">최근 7일 호출 기록이 없어요.</p>
        ) : (
          <div className="space-y-4">
            <div className="overflow-x-auto">
              <table aria-label="용도별 AI 호출 (최근 7일 합)" className="w-full text-left text-caption">
                <thead className="text-ink-sub">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3 font-normal">용도</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">호출</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">오류</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">성공률</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">평균 지연</th>
                    <th scope="col" className="py-2 text-right font-normal">토큰 (입력 / 출력)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {byPurpose.map((t) => (
                    <TotalRow key={t.purpose} name={purposeName(t.purpose)} total={t} />
                  ))}
                  <TotalRow name="전체" total={all} strong />
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto">
              <table aria-label="날짜별 AI 호출" className="w-full text-left text-caption">
                <thead className="text-ink-sub">
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-3 font-normal">날짜</th>
                    <th scope="col" className="py-2 pr-3 text-right font-normal">호출</th>
                    <th scope="col" className="py-2 text-right font-normal">오류</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {perDay.map((d) => (
                    <tr key={d.day}>
                      <td className="whitespace-nowrap py-2 pr-3">{formatDate(d.day)}{d.day === usage.today && " (오늘)"}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatCount(d.calls)}</td>
                      <td className="py-2 text-right tabular-nums">{formatCount(d.errors)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <h3 className="mb-1 mt-4 text-caption font-semibold">최근 오류 (최대 10건)</h3>
        {usage.recentErrors.length === 0 ? (
          <p className="text-caption text-ink-sub">최근 7일 오류 기록이 없어요.</p>
        ) : (
          <ul className="divide-y divide-line text-caption">
            {usage.recentErrors.map((e, i) => (
              <li key={`${e.at}-${i}`} className="space-y-0.5 py-2">
                <p className="text-ink-sub">
                  {formatSeoulTime(e.at)} · {purposeName(e.purpose)}
                  {e.status && ` · ${e.status}`}
                </p>
                <p className="break-all">{e.error}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function TotalRow({ name, total, strong = false }: { name: string; total: AiCallTotal; strong?: boolean }) {
  return (
    <tr className={strong ? "font-semibold" : undefined}>
      <th scope="row" className="py-2 pr-3 text-left font-[inherit]">{name}</th>
      <td className="py-2 pr-3 text-right tabular-nums">{formatCount(total.calls)}</td>
      <td className="py-2 pr-3 text-right tabular-nums">{formatCount(total.errors)}</td>
      <td className="py-2 pr-3 text-right tabular-nums">{formatOrDash(total.successRate, "%")}</td>
      <td className="py-2 pr-3 text-right tabular-nums">{formatOrDash(total.avgLatencyMs, "ms")}</td>
      <td className="py-2 text-right tabular-nums">
        {formatCount(total.tokensIn)} / {formatCount(total.tokensOut)}
      </td>
    </tr>
  );
}
