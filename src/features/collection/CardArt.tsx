import { useId } from "react";
import { cardArtSpec, type CardArtInput, type CardArtSpec } from "@/domain/cardArt";

const W = 120;
const H = 90;
/** 땅(수평선) 높이 */
const GROUND = 70;
const CONTAINMENT_X = [28, 52] as const;

/**
 * 도감 카드 그림 (절차 생성 SVG). 부지 팔레트 + 발전소 실루엣 + 씨앗 무늬, 희귀는 은박 그라데이션.
 * 미획득(locked)은 회색 실루엣만. 색은 globals.css `.card-art`의 변수만 쓴다.
 * 카드 제목이 바로 옆에 있으면 장식이므로 label 없이 쓴다(aria-hidden). 그림만 따로 쓸 때만 label을 준다.
 */
export function CardArt({
  event,
  locked = false,
  label,
  className = "",
}: {
  event: CardArtInput;
  locked?: boolean;
  label?: string;
  className?: string;
}) {
  const spec = cardArtSpec(event);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const ids = { sky: `${uid}-sky`, pat: `${uid}-pat`, foil: `${uid}-foil` };
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className={`card-art ${className}`}
      data-card-art=""
      data-site={spec.site}
      data-state={locked ? "locked" : "earned"}
      data-rare={!locked && spec.foil ? "" : undefined}
      focusable="false"
      {...a11y}
    >
      <defs>
        <clipPath id={ids.sky}>
          <rect width={W} height={GROUND} />
        </clipPath>
        {!locked && <PatternDef spec={spec} id={ids.pat} />}
        {!locked && spec.foil && (
          <linearGradient id={ids.foil} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" className="a-foil-1" />
            <stop offset="0.5" className="a-foil-2" />
            <stop offset="1" className="a-foil-3" />
          </linearGradient>
        )}
      </defs>
      <rect width={W} height={H} className="a-bg" />
      {!locked && (
        <g clipPath={`url(#${ids.sky})`}>
          {spec.pattern.kind === "rings" ? (
            <Rings spec={spec} />
          ) : (
            <rect width={W} height={GROUND} fill={`url(#${ids.pat})`} />
          )}
          <circle cx={sunX(spec)} cy={20} r={7} className="a-mid" />
        </g>
      )}
      <Plant spec={spec} />
      <rect y={GROUND + 2} width={W} height={H - GROUND - 2} className="a-sea" />
      <path d={wave(78, spec.wavePhase)} className="a-wave" />
      <path d={wave(85, (spec.wavePhase + 0.5) % 1)} className="a-wave" />
      {!locked && spec.cultureBand && <rect width={W} height={3} className="a-culture" />}
      {!locked && spec.foil && (
        <>
          <rect width={W} height={H} fill={`url(#${ids.foil})`} className="a-foil" />
          <path d="M70 0 L86 0 L36 90 L20 90 Z" className="a-sheen" />
        </>
      )}
    </svg>
  );
}

function sunX(s: CardArtSpec) {
  return 14 + s.sunX * 92;
}

function PatternDef({ spec, id }: { spec: CardArtSpec; id: string }) {
  const { kind, angle, step } = spec.pattern;
  if (kind === "rings") return null;
  return (
    <pattern id={id} width={step} height={step} patternUnits="userSpaceOnUse" patternTransform={`rotate(${angle})`}>
      {kind === "dots" && <circle cx={step / 2} cy={step / 2} r={0.9} className="a-mid" />}
      {(kind === "lines" || kind === "grid") && <path d={`M0 0 V${step}`} className="a-line" />}
      {kind === "grid" && <path d={`M0 0 H${step}`} className="a-line" />}
    </pattern>
  );
}

/** 해를 중심으로 한 동심원 무늬 */
function Rings({ spec }: { spec: CardArtSpec }) {
  const cx = sunX(spec);
  return (
    <g>
      {Array.from({ length: 9 }, (_, i) => (
        <circle key={i} cx={cx} cy={20} r={10 + i * spec.pattern.step} className="a-line" />
      ))}
    </g>
  );
}

/** 격납건물 2기(이 호기 강조) + 터빈건물 + 굴뚝. 가압중수로는 돔이 낮고 넓다 */
function Plant({ spec }: { spec: CardArtSpec }) {
  const h = spec.newSite ? 16 : 12;
  const domeRy = spec.reactor === "phwr" ? 4 : 10;
  const cyl = spec.reactor === "phwr" ? h + 3 : h;
  const containment = (cx: number) =>
    `M${cx - 10} ${GROUND} V${GROUND - cyl} A10 ${domeRy} 0 0 1 ${cx + 10} ${GROUND - cyl} V${GROUND} Z`;
  const stackX = spec.stackSide === "left" ? 9 : 107;
  return (
    <g>
      <rect x={stackX} y={GROUND - 36} width={3} height={36} className="a-shape a-deep" opacity={0.7} />
      <rect x={64} y={GROUND - 12} width={38} height={12} className="a-shape a-deep" opacity={0.7} />
      <rect x={70} y={GROUND - 16} width={22} height={4} className="a-shape a-deep" opacity={0.7} />
      {CONTAINMENT_X.map((cx, i) => (
        <path
          key={cx}
          d={containment(cx)}
          className="a-shape a-deep"
          opacity={i === spec.twin ? 1 : 0.55}
        />
      ))}
      <rect y={GROUND} width={W} height={2} className="a-shape a-deep" />
    </g>
  );
}

/** 잔잔한 물결 (파장 16, 진폭 1.5) */
function wave(y: number, phase: number): string {
  const L = 16;
  let x = -L - phase * L;
  let d = `M${x.toFixed(1)} ${y}`;
  while (x < W + L) {
    d += ` q${L / 4} -1.5 ${L / 2} 0 t${L / 2} 0`;
    x += L;
  }
  return d;
}
