"use client";
import { useState, useSyncExternalStore } from "react";
import { MASCOT_PX, type MascotId, type MascotPlacement, type MascotSize } from "@/domain/mascot";
import { readMascotEnabled, subscribeMascot } from "@/features/settings/mascotPref";

/** "캐릭터 보이기" 설정. 서버 렌더링·하이드레이션 중에는 꺼짐으로 두어 끈 사람에게 이미지 요청이 가지 않게 한다 */
export function useMascotEnabled(): boolean {
  return useSyncExternalStore(subscribeMascot, () => readMascotEnabled(), () => false);
}

/**
 * 한수원 캐릭터 웅찌 (10_캐릭터_웅찌_적용계획, 05_UXUI 6-1절). 이미지는 저장소에 없고
 * `/api/mascot/<id>`가 비공개 버킷에서 로그인 사용자에게만 내준다. 못 불러오면(비로그인·로컬 모드·파일 없음)
 * 아무것도 그리지 않아 문구만 남는다. 자리를 미리 잡지 않으므로 없어도 레이아웃이 깨지지 않는다.
 * 기본은 장식(alt="" + aria-hidden). 의미가 있으면 label로 짧은 대체 텍스트를 준다.
 * 움직임은 등장 1회(globals.css .mascot), 모션 줄이기 설정이면 없다. 늘이기·색 바꾸기 없음(정사각 상자 안 비율 유지).
 */
export function Woongzzi({
  pose,
  size,
  decorative = true,
  label,
  className,
}: {
  pose: MascotId;
  size: MascotSize;
  decorative?: boolean;
  label?: string;
  /** 바깥 상자 클래스. 주면 기본 배치(inline-block)를 대신한다 */
  className?: string;
}) {
  const enabled = useMascotEnabled();
  const [failed, setFailed] = useState<string | null>(null);
  if (!enabled || failed === pose) return null;
  const px = MASCOT_PX[size];
  const meaningful = !decorative && !!label;
  return (
    <span data-mascot={pose} className={`mascot shrink-0 ${className || "inline-block align-middle"}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 인증 라우트가 내주는 작은 WebP라 이미지 최적화를 거치지 않는다 */}
      <img
        src={`/api/mascot/${pose}`}
        width={px}
        height={px}
        alt={meaningful ? label : ""}
        aria-hidden={meaningful ? undefined : true}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(pose)}
        className="block object-contain"
        style={{ width: px, height: px }}
      />
    </span>
  );
}

/** 배치 규칙(domain/mascot.ts) 결과를 그대로 그린다. null이면 아무것도 없다 */
export function MascotSlot({ placement, className }: { placement: MascotPlacement | null; className?: string }) {
  if (!placement) return null;
  return <Woongzzi pose={placement.pose} size={placement.size} className={className} />;
}
