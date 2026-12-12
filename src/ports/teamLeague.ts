/** 팀 목표·팀 리그 읽기·설정 포트 (T5.6). 실제 권한 검사는 DB(security definer 함수·RLS)가 한다. */
import type { RankingRow } from "@/domain/gamification/team";

/** 내 팀 이번 주 합계. 팀원 개인 값은 없고 합계와 "내" 값만 */
export interface TeamWeekSummary {
  teamName: string;
  /** 월요일 YYYY-MM-DD (서울) */
  weekStart: string;
  memberCount: number;
  scenarios: number;
  dailyDays: number;
  /** 관리자가 정한 주간 목표 (없으면 null → 기본값) */
  weeklyGoal: number | null;
  my: { xp: number; scenarios: number; dailyDays: number };
  optedIn: boolean;
}

export type TeamLeagueState =
  | { status: "signedOut" }
  | { status: "noTeam"; optedIn: boolean }
  | { status: "ready"; week: TeamWeekSummary; ranking: RankingRow[] };

export interface LeagueSettings {
  optedIn: boolean;
  /** 이름을 켜면 팀원에게 보이는 이름 */
  displayName: string | null;
}

export interface TeamLeague {
  load(): Promise<TeamLeagueState>;
  /** 로그인 전이면 null */
  settings(): Promise<LeagueSettings | null>;
  /** 성공 여부 */
  setOptIn(on: boolean): Promise<boolean>;
  setDisplayName(name: string): Promise<boolean>;
}
