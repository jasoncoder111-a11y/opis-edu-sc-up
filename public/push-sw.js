// 하루 한 번 알림 전용 서비스 워커 (T5.7). 알림 표시·누르기만 한다 (캐시·오프라인 없음).
// 사용자가 설정에서 알림을 켤 때만 scope "/push/"로 등록한다. 이 범위에는 페이지가 없어 어떤 화면도 가로채지 않고,
// 앱 전체 서비스 워커(T3.12, scope "/")와 따로 산다. 두 워커를 합칠 때는 아래 두 처리기를 그쪽으로 옮기고 이 파일을 지운다.
// 시험: src/features/notifications/pushSw.test.ts (이 파일을 그대로 불러 처리기를 부른다)

// 같은 사이트 주소만 연다. URL 해석 결과의 origin으로 판단한다 ("//다른곳", "/\다른곳", 탭·줄바꿈 섞인 주소 포함).
// 아니면 3분 도전(/daily)
function safeUrl(p) {
  const origin = self.location.origin;
  if (typeof p === "string") {
    try {
      const u = new URL(p, origin);
      if (u.origin === origin) return u.href;
    } catch {
      // 해석할 수 없는 주소
    }
  }
  return new URL("/daily", origin).href;
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  if (typeof data !== "object" || data === null) data = {};
  const title = typeof data.title === "string" ? data.title : "나라면 ?!";
  const body = typeof data.body === "string" ? data.body : "오늘의 3분 도전이 준비돼 있어요.";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "daily",
      lang: "ko",
      data: { url: safeUrl(data.url) },
    }),
  );
});

// 이 워커는 페이지를 맡지 않아(scope "/push/") 열린 창을 옮길 수 없다 → 새 창(설치한 앱이면 앱)으로 연다
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data;
  event.waitUntil(self.clients.openWindow(safeUrl(data && data.url)));
});
