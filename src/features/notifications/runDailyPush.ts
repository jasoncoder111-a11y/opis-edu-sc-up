/**
 * 하루 한 번 알림 보내기 (T5.7). 매시 한 번 /api/push/send가 부른다.
 * 1) DB가 지금 시에 받을 사람을 "오늘 보냄"으로 먼저 표시하고 기기를 돌려준다 → 하루 한 번을 넘지 않는다.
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
}

/** 동시에 보내는 수 (서버리스 함수 한 번에 무리하지 않게) */
const PARALLEL = 10;

export async function runDailyPush(deps: DailyPushDeps, now: Date): Promise<DailyPushReport> {
  const { day, hour } = seoulDayHour(now);
  const due = await deps.claim(day, hour);
  const report: DailyPushReport = { day, hour, devices: due.length, sent: 0, expired: 0, failed: 0 };
  for (let i = 0; i < due.length; i += PARALLEL) {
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
  return report;
}
