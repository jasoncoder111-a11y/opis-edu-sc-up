/**
 * 나 > 설정 > 알림 카드 (T5.7). 서버 컴포넌트: 세션(쿠키)을 읽으므로 Suspense 안에서 쓴다.
 * - 키(VAPID·서버 키)가 없거나 로컬 모드: "준비 중"만, 아무것도 하지 않는다.
 * - 로그인 전: 로그인 안내.
 * - 그 밖: 켜기/끄기(기본 꺼짐) + 받을 시각.
 */
import { notificationSettings, pushPublicKey } from "@/composition.server";
import { ButtonLink, Card } from "@/features/ui";
import { NotificationToggle } from "./NotificationToggle";

export async function NotificationCard() {
  // 세션을 먼저 읽는다 (요청 시점으로 넘어간 뒤 환경변수를 읽도록)
  const prefs = notificationSettings ? await notificationSettings.load().catch(() => null) : null;
  const publicKey = pushPublicKey();
  return (
    <Card>
      <section aria-labelledby="notify-title">
        <h2 id="notify-title" className="mb-2 font-semibold">
          알림
        </h2>
        {!publicKey ? (
          <p className="text-ink-sub">하루 한 번 알림은 준비 중이에요.</p>
        ) : !prefs ? (
          <div className="space-y-3">
            <p>로그인하면 알림을 켤 수 있어요</p>
            <div className="flex justify-end">
              <ButtonLink href={`/login?next=${encodeURIComponent("/me/settings")}`}>로그인</ButtonLink>
            </div>
          </div>
        ) : (
          <NotificationToggle publicKey={publicKey} enabled={prefs.enabled} hour={prefs.hour} />
        )}
      </section>
    </Card>
  );
}
