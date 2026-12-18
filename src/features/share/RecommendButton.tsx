"use client";
import { useState } from "react";
import { recommendShare, shareOrCopy, type ShareResult } from "./recommend";

const MESSAGE: Partial<Record<ShareResult, string>> = {
  copied: "링크를 복사했어요. 동료에게 붙여 넣어 보내 주세요.",
  failed: "링크를 복사하지 못했어요. 아래 주소를 직접 보내 주세요.",
};

/** 완료 화면 "동료에게 추천" (T5.6). 누른 사람만 보내고, 누가 보냈는지·결과는 어디에도 남기지 않는다 */
export function RecommendButton({ event }: { event: { id: string; title: string } }) {
  const [result, setResult] = useState<{ status: ShareResult; url: string } | null>(null);

  async function onClick() {
    const data = recommendShare(event, window.location.origin);
    const status = await shareOrCopy(data, navigator);
    setResult({ status, url: data.url });
  }

  const message = result && MESSAGE[result.status];
  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        className="min-h-12 w-full rounded-button border border-line bg-surface"
      >
        동료에게 추천
      </button>
      <p role="status" className="mt-2 text-caption text-ink-sub empty:hidden">
        {message}
      </p>
      {result?.status === "failed" && <p className="mt-1 break-all text-caption select-all">{result.url}</p>}
    </div>
  );
}
