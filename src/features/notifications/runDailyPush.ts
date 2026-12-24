/**
 * 하루 한 번 알림 보내기 (T5.7). 매시 한 번 /api/push/send가 부른다.
 * 1) DB가 지금 시에 받을 사람을 "오늘 보냄"으로 먼저 표시하고 기기를 돌려준다 → 하루 한 번을 넘지 않는다.
 *    한 번에 최대 CLAIM_BATCH명, 0명이 될 때까지 되풀이하되 시간 예산(45초)을 넘기면 멈춘다.
 * 2) 기기마다 담담한 문구 하나를 보낸다 (같은 사람의 여러 기기에는 같은 알림 1개).
 * 3) 404·410(구독 끝남)은 지운다. 그 밖의 실패는 그날 다시 보내지 않는다 (덜 보내는 쪽으로 실패).
 * 기기 주소·키는 기록하지 않는다 (숫자만 돌려준다).
 */
import { dailyMessage, pushOutcome, seoulDayHour } from "@/domain/notification";
import type { DailyPushDeps } from "@/ports/notifications";

export interface DailyPushReport {
  day: string;
  hour: number;
  devices: number;
  sent: number;
  expired: number;
  failed: number;
  /** 이미 "오늘 보냄"으로 표시됐지만 시간 예산이 다해 보내지 못한 기기 (그날은 건너뜀, 덜 보내는 쪽) */
  skipped: number;
  /** 시간 예산을 다 써서 멈췄는지. 아직 표시하지 않은 사람도 그 시에는 받지 못한다 (다음 시는 다른 사람 차례) */
  stoppedEarly: boolean;
}

/** 동시에 보내는 수 */
const PARALLEL = 20;
/** 한 번에 표시·가져오는 사람 수 (DB claim_daily_push p_limit) */
export const CLAIM_BATCH = 200;
/**
 * 라우트 최대 실행 60초 안에서 쓸 시간. 이 시간이 지나면 새 묶음을 가져오지 않고, 남은 기기도 보내지 않는다.
 * 기기 하나의 시간 초과가 5초라 마지막 묶음이 끝나도 60초 안이다.
 */
export const TIME_BUDGET_MS = 45_000;

export async function runDailyPush(
  deps: DailyPushDeps,
  now: Date,
  clock: () => number = Date.now,
): Promise<DailyPushReport> {
  const { day, hour } = seoulDayHour(now);
  const started = clock();
  const overBudget = () => clock() - started >= TIME_BUDGET_MS;
  const report: DailyPushReport = {
    day, hour, devices: 0, sent: 0, expired: 0, failed: 0, skipped: 0, stoppedEarly: false,
  };
  while (!report.stoppedEarly) {
    if (overBudget()) {
      report.stoppedEarly = true;
      break;
    }
    const due = await deps.claim(day, hour, CLAIM_BATCH);
    if (due.length === 0) break;
    report.devices += due.length;
    for (let i = 0; i < due.length; i += PARALLEL) {
      if (overBudget()) {
        report.stoppedEarly = true;
        report.skipped += due.length - i;
        break;
      }
      await Promise.all(
        due.slice(i, i + PARALLEL).map(async (d) => {
          let status: number | undefined;
          try {
            status = await deps.send(d, dailyMessage(d.jobMode, day));
          } catch {
            status = undefined;
          }
          const outcome = pushOutcome(status);
          report[outcome] += 1;
          if (outcome === "expired") await deps.remove(d.endpoint).catch(() => undefined);
        }),
      );
    }
  }
  return report;
}
