// 하루 한 번 알림 전용 서비스 워커 (T5.7). 알림 표시·누르기만 한다 (캐시·오프라인 없음).
// 사용자가 설정에서 알림을 켤 때만 scope "/push/"로 등록한다. 이 범위에는 페이지가 없어 어떤 화면도 가로채지 않고,
// 앱 전체 서비스 워커(T3.12, scope "/")와 따로 산다. 두 워커를 합칠 때는 아래 두 처리기를 그쪽으로 옮기고 이 파일을 지운다.
// 같은 사이트 안 경로만 ("//다른곳" 금지)
function safePath(p) {
  return typeof p === "string" && p.startsWith("/") && !p.startsWith("//") ? p : "/daily";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title : "나라면 ?!";
  const body = typeof data.body === "string" ? data.body : "오늘의 3분 도전이 준비돼 있어요.";
  const url = safePath(data.url);
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "daily",
      lang: "ko",
      data: { url },
    }),
  );
});

// 이 워커는 페이지를 맡지 않아(scope "/push/") 열린 창을 옮길 수 없다 → 새 창(설치한 앱이면 앱)으로 연다
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data && event.notification.data.url;
  event.waitUntil(self.clients.openWindow(new URL(safePath(path), self.location.origin).href));
});
