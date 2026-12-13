"use server";
import { refresh } from "next/cache";
import { teamLeague } from "@/composition.server";
import { DISPLAY_NAME_MAX, parseDisplayName } from "@/domain/gamification/team";

export interface LeagueFormState {
  status: "idle" | "done" | "error";
  message?: string;
}

/** "팀 순위에 내 이름 보이기" 켜기/끄기. 끄면 다음 조회부터 바로 빠진다 (저장된 순위표 없음) */
export async function setLeagueOptIn(on: boolean): Promise<boolean> {
  if (!teamLeague || typeof on !== "boolean") return false;
  const ok = await teamLeague.setOptIn(on);
  if (ok) refresh();
  return ok;
}

/** 팀에 보일 이름 저장 (이름을 켠 경우에만 팀원에게 보인다) */
export async function saveDisplayName(_prev: LeagueFormState, form: FormData): Promise<LeagueFormState> {
  if (!teamLeague) return { status: "error", message: "로그인 후에 바꿀 수 있어요." };
  const name = parseDisplayName(form.get("displayName"));
  if (!name) return { status: "error", message: `이름은 1~${DISPLAY_NAME_MAX}자로 적어 주세요.` };
  const ok = await teamLeague.setDisplayName(name);
  if (!ok) return { status: "error", message: "저장하지 못했어요. 다시 로그인해 주세요." };
  refresh();
  return { status: "done", message: "이름을 저장했어요." };
}
