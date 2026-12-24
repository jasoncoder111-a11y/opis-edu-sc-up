/**
 * Web Push 보내기 (T5.7). VAPID 키는 서버 환경변수에만 둔다 (Vercel 환경변수, 저장소에 넣지 않음).
 *   VAPID_PUBLIC_KEY (또는 NEXT_PUBLIC_VAPID_PUBLIC_KEY)  공개 키. 브라우저 구독에 쓰인다
 *   VAPID_PRIVATE_KEY                                     비공개 키. 서버 전용
 *   VAPID_SUBJECT                                         연락처 mailto: 또는 https: (localhost 금지, Apple이 거절)
 * 하나라도 없으면 null → 설정 화면은 "준비 중", 보내기 라우트는 아무것도 하지 않는다.
 */
export interface VapidEnv {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function vapidEnv(env: Record<string, string | undefined> = process.env): VapidEnv | null {
  const publicKey = (env.VAPID_PUBLIC_KEY ?? env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  const subject = env.VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject || !/^(mailto:|https:\/\/)/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}
