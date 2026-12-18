"use client";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { hourLabel, NOTIFY_HOURS, vapidKeyBytes } from "@/domain/notification";
import { disableNotifications, enableNotifications, setNotificationHour } from "./notificationActions";

/** 알림 전용 서비스 워커 (public/push-sw.js). 페이지가 없는 범위라 어떤 화면도 가로채지 않는다 */
const SW_URL = "/push-sw.js";
const SW_SCOPE = "/push/";

const noop = () => () => {};
/** 이 브라우저가 Web Push를 지원하는지 (서버 렌더에서는 null = 아직 모름) */
function useSupport(): boolean | null {
  return useSyncExternalStore(
    noop,
    () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window,
    () => null,
  );
}

async function activeRegistration(): Promise<ServiceWorkerRegistration> {
  const reg = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE });
  if (reg.active) return reg;
  const sw = reg.installing ?? reg.waiting;
  if (sw) {
    await new Promise<void>((resolve) => {
      const done = () => (sw.state === "activated" || sw.state === "redundant") && resolve();
      sw.addEventListener("statechange", done);
      done();
    });
  }
  return reg;
}

async function existingSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  return reg ? reg.pushManager.getSubscription() : null;
}

type Problem = "denied" | "failed" | null;

/**
 * 나 > 설정 > 알림 (T5.7). 기본 꺼짐. 브라우저 권한은 [켜기]를 누른 순간에만 묻는다.
 * 켜져 있지만 이 기기가 구독하지 않았으면 "이 기기에서도 받기"를 보여 준다.
 */
export function NotificationToggle({
  publicKey,
  enabled,
  hour: savedHour,
}: {
  publicKey: string;
  enabled: boolean;
  hour: number;
}) {
  const supported = useSupport();
  const [on, setOn] = useState(enabled);
  const [hour, setHour] = useState(savedHour);
  const [problem, setProblem] = useState<Problem>(null);
  const [deviceOn, setDeviceOn] = useState<boolean | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!supported) return;
    existingSubscription()
      .then((s) => setDeviceOn(s !== null))
      .catch(() => setDeviceOn(false));
  }, [supported]);

  const subscribeHere = () =>
    start(async () => {
      setProblem(null);
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setProblem("denied");
          return;
        }
        const reg = await activeRegistration();
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKeyBytes(publicKey) }));
        if (!(await enableNotifications(sub.toJSON(), hour))) throw new Error("save");
        setOn(true);
        setDeviceOn(true);
      } catch {
        setProblem("failed");
      }
    });

  const turnOff = () =>
    start(async () => {
      setProblem(null);
      const sub = await existingSubscription().catch(() => null);
      if (!(await disableNotifications(sub?.endpoint ?? null))) {
        setProblem("failed");
        return;
      }
      await sub?.unsubscribe().catch(() => undefined);
      setOn(false);
      setDeviceOn(false);
    });

  const changeHour = (next: number) => {
    const prev = hour;
    setHour(next);
    if (!on) return; // 꺼져 있으면 켤 때 함께 저장한다
    start(async () => {
      setProblem(null);
      if (!(await setNotificationHour(next))) {
        setHour(prev);
        setProblem("failed");
      }
    });
  };

  if (supported === false) {
    return (
      <p className="text-ink-sub">
        이 브라우저에서는 알림을 받을 수 없어요. 아이폰은 Safari에서 &lsquo;홈 화면에 추가&rsquo;한 앱으로 열면 받을 수
        있어요.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p id="notify-toggle-label">하루 한 번 알림 받기</p>
          <p id="notify-toggle-desc" className="text-caption text-ink-sub">
            고른 시각에 오늘의 3분 도전을 한 번만 알려 드려요. 기본은 꺼져 있어요.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="notify-toggle-label"
          aria-describedby="notify-toggle-desc"
          disabled={pending || supported === null}
          onClick={on ? turnOff : subscribeHere}
          className="flex min-h-12 min-w-12 shrink-0 items-center justify-center disabled:opacity-60"
        >
          <span
            aria-hidden
            className={`relative h-7 w-12 rounded-chip transition-colors duration-200 ${on ? "bg-primary" : "bg-line"}`}
          >
            <span
              className={`absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow-card transition-transform duration-200 ease-out ${
                on ? "translate-x-5" : ""
              }`}
            />
          </span>
        </button>
      </div>
      <label className="flex items-center justify-between gap-3">
        <span>받을 시각 (한국 시간)</span>
        <select
          value={hour}
          disabled={pending}
          onChange={(e) => changeHour(Number(e.target.value))}
          className="min-h-12 rounded-button border border-line bg-surface px-3 disabled:opacity-60"
        >
          {NOTIFY_HOURS.map((h) => (
            <option key={h} value={h}>
              {hourLabel(h)}
            </option>
          ))}
        </select>
      </label>
      <p className="text-caption text-ink-sub">교대 근무에 맞춰 아무 시각이나 고를 수 있어요. 하루에 두 번 오지 않아요.</p>
      {on && deviceOn === false && (
        <button
          type="button"
          disabled={pending}
          onClick={subscribeHere}
          className="min-h-12 rounded-button border border-line px-4 font-semibold disabled:opacity-60"
        >
          이 기기에서도 받기
        </button>
      )}
      {problem === "denied" && (
        <p role="alert" className="text-caption text-ink-sub">
          브라우저에서 알림이 꺼져 있어요. 휴대폰이나 브라우저 설정에서 이 사이트의 알림을 허용한 뒤 다시 켜 주세요.
        </p>
      )}
      {problem === "failed" && (
        <p role="alert" className="text-caption text-danger">
          저장하지 못했어요. 잠시 뒤 다시 해 주세요.
        </p>
      )}
    </div>
  );
}
