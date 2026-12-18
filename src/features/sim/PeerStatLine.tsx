"use client";
import { useEffect, useState } from "react";
import { peerStatText } from "@/domain/peerStats";
import { choosePeerStat } from "./peerStatsActions";

/**
 * 결과 시트 한 줄 "동료 62%도 같은 선택을 했어요" (05_UXUI 5.4·6절, 개인 이름 없음).
 * 동료가 5명 미만이거나 로컬 모드·로그인 전이면 아무것도 그리지 않는다 (지어낸 숫자 없음).
 */
export function PeerStatLine({ sceneId, choiceId }: { sceneId: string; choiceId: string }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    choosePeerStat(sceneId, choiceId)
      .then((s) => {
        if (alive) setText(s ? peerStatText(s) : null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sceneId, choiceId]);
  if (!text) return null;
  return <p className="mt-3 text-caption text-ink-sub">{text}</p>;
}
