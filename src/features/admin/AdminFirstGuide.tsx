"use client";

import { useSyncExternalStore } from "react";
import { FLOW_STEPS, readAdminGuideSeen, writeAdminGuideSeen } from "@/domain/reviewGuide";
import { Card } from "@/features/ui";

const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/**
 * /admin 첫 방문 안내 (T9.7, 09 G6): 검수 → 게시·반려·내리기 흐름을 한 번 보여 준다.
 * [확인했어요]를 누르면 이 기기에서 다시 뜨지 않는다. 서버에 저장하지 않는다(새 표 없음).
 * 서버 렌더·하이드레이션 중에는 숨겨 두어 깜빡이지 않는다.
 */
export function AdminFirstGuide() {
  const seen = useSyncExternalStore(
    subscribe,
    () => readAdminGuideSeen(storage()),
    () => true,
  );
  if (seen) return null;
  return (
    <Card className="mb-4">
      <section aria-labelledby="admin-first-guide-title" data-testid="admin-first-guide">
        <h2 id="admin-first-guide-title" className="text-title">
          검수는 이렇게 해요
        </h2>
        <ol className="mt-2 space-y-2">
          {FLOW_STEPS.map((s, i) => (
            <li key={s.id}>
              <strong>
                {i + 1}. {s.title}
              </strong>
              <span className="block text-caption text-ink-sub">{s.text}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-caption text-ink-sub">시나리오·사건 분석 상세 화면 위쪽의 &quot;검수 체크리스트&quot;에서 확인할 것을 다시 볼 수 있어요.</p>
        <button
          type="button"
          onClick={() => {
            writeAdminGuideSeen(storage());
            listeners.forEach((l) => l());
          }}
          className="mt-3 inline-flex min-h-12 items-center rounded-card bg-primary px-4 font-semibold text-on-primary"
        >
          확인했어요
        </button>
      </section>
    </Card>
  );
}
