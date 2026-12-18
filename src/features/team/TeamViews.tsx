/**
 * 팀 목표·팀 리그 화면 (T5.6). 서버 컴포넌트: 세션(쿠키)을 읽으므로 Suspense 안에서 쓴다.
 * 로컬 모드(서버 연결 없음)·로그인 전에는 "로그인하면 팀 목표가 보여요"만 보여 주고, 지어낸 동료를 만들지 않는다.
 */
import Link from "next/link";
import { serverMode, teamLeague } from "@/composition.server";
import {
  buildRanking,
  formatWeekRange,
  goalMessage,
  goalProgress,
  teamGoalTarget,
  weekFromStart,
  type GoalProgress,
} from "@/domain/gamification/team";
import { mascotFor } from "@/domain/mascot";
import type { TeamLeagueState, TeamWeekSummary } from "@/ports/teamLeague";
import { MascotSlot } from "@/features/mascot/Woongzzi";
import { ButtonLink, Card, Chip, EmptyState, ProgressBar } from "@/features/ui";
import { DisplayNameForm, LeagueOptInToggle } from "./LeagueSettingsForms";

async function loadState(): Promise<TeamLeagueState | "error"> {
  if (!teamLeague) return { status: "signedOut" };
  try {
    return await teamLeague.load();
  } catch {
    return "error";
  }
}

function progressOf(week: TeamWeekSummary): GoalProgress {
  return goalProgress(
    { scenarios: week.scenarios, dailyDays: week.dailyDays },
    teamGoalTarget(week.memberCount, week.weeklyGoal),
  );
}

function GoalBar({ p, className = "" }: { p: GoalProgress; className?: string }) {
  return (
    <ProgressBar
      className={className}
      value={p.done}
      max={p.target}
      fillClass="bg-xp"
      label="이번 주 팀 목표 진행"
      valueText={`목표 ${p.target}회 중 ${p.done}회`}
    />
  );
}

function SignInPrompt({ next }: { next: string }) {
  return (
    <div className="mt-2 space-y-3">
      <p>로그인하면 팀 목표가 보여요</p>
      {serverMode === "supabase" ? (
        <div className="flex justify-end">
          <ButtonLink href={`/login?next=${encodeURIComponent(next)}`}>로그인</ButtonLink>
        </div>
      ) : (
        <p className="text-caption text-ink-sub">지금은 체험(로컬) 모드라 팀 기능이 꺼져 있어요.</p>
      )}
    </div>
  );
}

const NO_TEAM = "아직 소속 팀이 없어요. 관리자가 팀을 정하면 함께 목표를 채워요.";

// ── 홈 카드 (짧게) ─────────────────────────────────────────────────────

export async function TeamHomeCard() {
  const state = await loadState();
  return (
    <Card>
      <section aria-labelledby="team-card-title">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="team-card-title" className="font-semibold">
            이번 주 팀 목표
          </h2>
          {state !== "error" && state.status === "ready" && (
            <span className="truncate text-caption text-ink-sub">{state.week.teamName}</span>
          )}
        </div>
        {state === "error" ? (
          <p className="mt-2 text-ink-sub">팀 목표를 지금 불러오지 못했어요.</p>
        ) : state.status === "signedOut" ? (
          <SignInPrompt next="/" />
        ) : state.status === "noTeam" ? (
          <p className="mt-2 text-ink-sub">{NO_TEAM}</p>
        ) : (
          <HomeReady week={state.week} />
        )}
      </section>
    </Card>
  );
}

function HomeReady({ week }: { week: TeamWeekSummary }) {
  const p = progressOf(week);
  return (
    <div className="mt-2">
      <p className="text-title tabular-nums">
        {p.done} / {p.target}회
      </p>
      <GoalBar p={p} className="mt-2" />
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="min-w-0 text-caption text-ink-sub">{goalMessage(p)}</p>
        <Link href="/team" className="inline-flex min-h-12 shrink-0 items-center text-primary">
          팀 보기 →
        </Link>
      </div>
    </div>
  );
}

export function TeamHomeCardSkeleton() {
  return (
    <Card>
      <p className="font-semibold">이번 주 팀 목표</p>
      <div className="mt-2 h-12 animate-pulse rounded-button bg-bg" role="status" aria-label="불러오는 중" />
    </Card>
  );
}

// ── /team ─────────────────────────────────────────────────────────────

export async function TeamPanel() {
  const state = await loadState();
  if (state === "error") {
    return (
      <Card className="flex items-center gap-3">
        <MascotSlot placement={mascotFor({ screen: "team", state: "error" })} />
        <p className="text-ink-sub">팀 목표를 지금 불러오지 못했어요. 잠시 뒤에 다시 열어 주세요.</p>
      </Card>
    );
  }
  if (state.status === "signedOut") {
    return (
      <>
        <Card>
          <h2 className="font-semibold">이번 주 팀 목표</h2>
          <SignInPrompt next="/team" />
        </Card>
        <HowItWorks />
      </>
    );
  }
  if (state.status === "noTeam") {
    return (
      <>
        <Card>
          <h2 className="font-semibold">이번 주 팀 목표</h2>
          {/* 빈 화면 안내 (09 G5). 팀은 관리자가 정해 학습자가 할 바로 가기가 없다. 웅찌는 팀 배치표에 없는 상황이라 두지 않는다 */}
          <EmptyState className="mt-2">{NO_TEAM}</EmptyState>
        </Card>
        <HowItWorks />
      </>
    );
  }
  const { week } = state;
  const p = progressOf(week);
  const ranking = buildRanking(state.ranking, week.memberCount);
  const range = formatWeekRange(weekFromStart(week.weekStart));
  return (
    <>
      <Card>
        <section aria-labelledby="team-goal-title">
          <div className="flex items-baseline justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <MascotSlot placement={mascotFor({ screen: "team", state: "ready", reached: p.reached })} />
              <h2 id="team-goal-title" className="min-w-0 truncate font-semibold">
                {week.teamName}
              </h2>
            </div>
            <span className="shrink-0 text-caption text-ink-sub">이번 주 {range}</span>
          </div>
          <p className="mt-2 text-display tabular-nums">
            {p.done} <span className="text-title text-ink-sub">/ {p.target}회</span>
          </p>
          <GoalBar p={p} className="mt-2" />
          <p className="mt-2">{p.reached ? `✓ ${goalMessage(p)}` : goalMessage(p)}</p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-caption">
            <div className="rounded-button bg-bg px-3 py-2">
              <dt className="text-ink-sub">시나리오 완료</dt>
              <dd className="font-semibold tabular-nums">{week.scenarios}회</dd>
            </div>
            <div className="rounded-button bg-bg px-3 py-2">
              <dt className="text-ink-sub">3분 도전 완주</dt>
              <dd className="font-semibold tabular-nums">{week.dailyDays}일</dd>
            </div>
          </dl>
          <p className="mt-2 text-caption text-ink-sub">
            팀원 {week.memberCount}명의 학습이 함께 쌓여요. 누가 얼마나 했는지는 보이지 않아요.
          </p>
        </section>
      </Card>

      <Card>
        <section aria-labelledby="team-me-title">
          <h2 id="team-me-title" className="font-semibold">
            나의 이번 주 기여
          </h2>
          <p className="mt-1 text-caption text-ink-sub">나에게만 보여요</p>
          <p className="mt-2 tabular-nums">
            시나리오 {week.my.scenarios}회 · 3분 도전 {week.my.dailyDays}일 · {week.my.xp} XP
          </p>
        </section>
      </Card>

      <Card>
        <section aria-labelledby="team-rank-title">
          <h2 id="team-rank-title" className="font-semibold">
            이름을 공개한 팀원
          </h2>
          <p className="mt-1 text-caption text-ink-sub">이번 주 XP 순 · 본인이 켠 사람만 보여요</p>
          {ranking.ranked.length > 0 ? (
            <ol className="mt-3 divide-y divide-line">
              {ranking.ranked.map((m, i) => (
                <li key={`${m.displayName}-${i}`} className="flex items-center gap-3 py-2">
                  <span className="w-6 shrink-0 text-center text-caption tabular-nums text-ink-sub">{m.rank}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {m.displayName}
                    {m.isMe && (
                      <span className="ml-1.5">
                        <Chip tone="xp">나</Chip>
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 tabular-nums">{m.weeklyXp} XP</span>
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState className="mt-3">아직 이름을 공개한 팀원이 없어요.</EmptyState>
          )}
          {ranking.othersCount > 0 && (
            <p className="mt-2 text-caption text-ink-sub">다른 팀원 {ranking.othersCount}명도 팀 목표에 함께하고 있어요.</p>
          )}
          <p className="mt-3 text-caption">
            {week.optedIn ? "내 이름이 팀원에게 보이고 있어요. " : "내 이름은 보이지 않아요. "}
            <Link href="/me/settings#team-league" className="text-primary">
              설정에서 바꾸기
            </Link>
          </p>
        </section>
      </Card>

      <HowItWorks />
    </>
  );
}

function HowItWorks() {
  return (
    <Card>
      <h2 className="mb-2 font-semibold">이렇게 셈해요</h2>
      <ul className="list-disc space-y-1 pl-5 text-caption text-ink-sub">
        <li>매주 월요일에 새로 시작해요 (월~일, 한국 시간)</li>
        <li>시나리오를 처음 완료하거나 3분 도전을 모두 마친 날이 팀 목표 1회예요</li>
        <li>기본 목표는 팀원 1명당 3회예요. 관리자가 팀 목표를 정할 수도 있어요</li>
        <li>개인 이름은 본인이 설정에서 켤 때만 보여요. 기본은 꺼져 있어요</li>
        <li>지난주 기록과 비교하거나 못 한 사람을 알리지 않아요</li>
      </ul>
    </Card>
  );
}

// ── 설정 ──────────────────────────────────────────────────────────────

export async function LeagueSettingsCard() {
  const settings = teamLeague ? await teamLeague.settings().catch(() => null) : null;
  return (
    <Card>
      <section id="team-league" aria-labelledby="league-settings-title" className="scroll-mt-4">
        <h2 id="league-settings-title" className="mb-2 font-semibold">
          팀 목표
        </h2>
        {settings ? (
          <div className="space-y-3">
            <LeagueOptInToggle optedIn={settings.optedIn} />
            <DisplayNameForm displayName={settings.displayName} />
            <Link href="/team" className="inline-flex min-h-12 items-center text-primary">
              팀 목표 보기 →
            </Link>
          </div>
        ) : (
          <SignInPrompt next="/me/settings" />
        )}
      </section>
    </Card>
  );
}
