import { connection } from "next/server";
import type { RankingRow } from "@/domain/gamification/team";
import type { TeamLeague, TeamWeekSummary } from "@/ports/teamLeague";
import { createSupabaseServer } from "./server";

async function session() {
  // 요청 시점에만 읽는다 (supabase-js 세션 읽기가 Date.now()를 써서 사전 렌더링 중 호출되면 Next가 오류를 남긴다)
  await connection();
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return sub ? { supabase, userId: sub } : null;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * 팀 합계는 my_team_week(), 이름 공개한 팀원은 my_team_ranking() (둘 다 security definer, 내 팀만).
 * 공개 설정·표시 이름은 본인 profiles 행 (RLS: 본인만, 열 권한: display_name·league_opt_in).
 */
export const supabaseTeamLeague: TeamLeague = {
  async load() {
    const s = await session();
    if (!s) return { status: "signedOut" };
    const [week, rank] = await Promise.all([s.supabase.rpc("my_team_week"), s.supabase.rpc("my_team_ranking")]);
    if (week.error || rank.error) throw new Error("팀 목표를 불러오지 못했어요");
    const row = (week.data as Record<string, unknown>[] | null)?.[0];
    if (!row) {
      const { data } = await s.supabase.from("profiles").select("league_opt_in").eq("id", s.userId).maybeSingle();
      return { status: "noTeam", optedIn: data?.league_opt_in === true };
    }
    const summary: TeamWeekSummary = {
      teamName: String(row.team_name ?? ""),
      weekStart: String(row.week_start ?? ""),
      memberCount: num(row.member_count),
      scenarios: num(row.scenarios),
      dailyDays: num(row.daily_days),
      weeklyGoal: typeof row.weekly_goal === "number" ? row.weekly_goal : null,
      my: { xp: num(row.my_xp), scenarios: num(row.my_scenarios), dailyDays: num(row.my_daily_days) },
      optedIn: row.opted_in === true,
    };
    const ranking: RankingRow[] = ((rank.data as Record<string, unknown>[] | null) ?? []).map((r) => ({
      displayName: String(r.display_name ?? ""),
      weeklyXp: num(r.weekly_xp),
      isMe: r.is_me === true,
    }));
    return { status: "ready", week: summary, ranking };
  },
  async settings() {
    const s = await session();
    if (!s) return null;
    const { data, error } = await s.supabase
      .from("profiles")
      .select("league_opt_in, display_name")
      .eq("id", s.userId)
      .maybeSingle();
    if (error || !data) return null;
    return { optedIn: data.league_opt_in === true, displayName: (data.display_name as string | null) ?? null };
  },
  async setOptIn(on) {
    const s = await session();
    if (!s) return false;
    const { error } = await s.supabase.from("profiles").update({ league_opt_in: on }).eq("id", s.userId);
    return !error;
  },
  async setDisplayName(name) {
    const s = await session();
    if (!s) return false;
    const { error } = await s.supabase.from("profiles").update({ display_name: name }).eq("id", s.userId);
    return !error;
  },
};
