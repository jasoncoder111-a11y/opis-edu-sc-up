/**
 * 하루 한 번 알림 포트 (T5.7). 실제 권한 검사는 DB(RLS·security definer 함수, 마이그레이션 033)가 한다.
 * 보내기 쪽은 테스트에서 가짜로 바꿔 "만료 구독 지우기·집계"를 확인하려고 포트로 둔다.
 */
import type { JobMode } from "@/domain/scenario";
import type { PushMessage, PushSubscriptionInput } from "@/domain/notification";

export interface NotificationPrefs {
  enabled: boolean;
  /** 받을 시각 (서울, 정시 0~23) */
  hour: number;
}

/** 설정 화면 (로그인 사용자 본인) */
export interface NotificationSettingsStore {
  /** 로그인 전이면 null, 아직 켠 적 없으면 기본값(꺼짐) */
  load(): Promise<NotificationPrefs | null>;
  /** 이 기기 구독을 저장하고 켠다 */
  enable(sub: PushSubscriptionInput, hour: number): Promise<boolean>;
  /** 끈다. 이 기기 구독이 있으면 지운다 */
  disable(endpoint: string | null): Promise<boolean>;
  setHour(hour: number): Promise<boolean>;
  /** 로그아웃할 때: 이 기기 구독만 지운다 (설정·다른 기기는 그대로) */
  forgetDevice(endpoint: string): Promise<boolean>;
}

/** 지금 시에 받을 사람의 기기 (이미 "오늘 보냄"으로 표시된 뒤) */
export interface DuePush extends PushSubscriptionInput {
  jobMode: JobMode | null;
}

export interface DailyPushDeps {
  /** 오늘(서울)·지금 시에 받을 사람을 최대 limit명 보낸 것으로 표시하고 그 기기 목록을 돌려준다 (DB claim_daily_push) */
  claim(day: string, hour: number, limit: number): Promise<DuePush[]>;
  /** 푸시 서비스 응답 코드 (네트워크 오류면 undefined) */
  send(sub: PushSubscriptionInput, message: PushMessage): Promise<number | undefined>;
  /** 끝난 구독(404·410) 지우기 */
  remove(endpoint: string): Promise<void>;
}
