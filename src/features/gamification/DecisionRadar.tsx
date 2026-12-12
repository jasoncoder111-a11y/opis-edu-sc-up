import { percent, profileSummary, type ProfileAxis } from "@/domain/gamification/profile";
import { Card } from "@/features/ui";

const W = 344;
const H = 222;
const CX = W / 2;
const CY = 118;
const R = 74;
const LABEL_GAP = 10;
const RINGS = [0.25, 0.5, 0.75, 1];

function dir(i: number, n: number) {
  const a = ((-90 + (360 / n) * i) * Math.PI) / 180;
  return { x: Math.cos(a), y: Math.sin(a) };
}

function pt(i: number, n: number, r: number) {
  const d = dir(i, n);
  return { x: CX + d.x * r, y: CY + d.y * r };
}

const fmt = (p: { x: number; y: number }) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`;

function valueText(a: ProfileAxis) {
  return a.ratio === null ? "아직 데이터 없음" : `${percent(a.ratio)}% · ${a.best}/${a.answered}`;
}

/**
 * /me 안전문화 판단 성향 레이더 (손으로 그린 SVG, 차트 라이브러리 없음).
 * 데이터가 없는 축은 0으로 그리지 않는다: 점선 축 + "아직 데이터 없음", 면은 데이터가 있는 이웃 축 사이에만 칠한다.
 * 그림은 보조기기에서 숨기고, 같은 값을 화면에 안 보이는 표로 읽어 준다.
 */
export function DecisionRadar({ axes }: { axes: ProfileAxis[] }) {
  const n = axes.length;
  const summary = profileSummary(axes);
  const known = axes.map((a) => a.ratio !== null);
  const points = axes.map((a, i) => pt(i, n, R * (a.ratio ?? 0)));
  // 이웃한 두 축이 모두 데이터가 있을 때만 그 사이를 칠하고 잇는다
  const pairs = axes.map((_, i) => [i, (i + 1) % n] as const).filter(([i, j]) => n > 2 && known[i] && known[j]);
  return (
    <section aria-labelledby="profile-heading">
      <h2 id="profile-heading" className="mb-1 font-semibold">
        안전문화 판단 성향
      </h2>
      <p className="mb-2 text-caption text-ink-sub">원인유형별로 최선의 선택을 한 비율이에요. 다시 풀면 바뀌어요.</p>
      <Card>
        <figure aria-labelledby="profile-heading" aria-describedby="profile-caption">
          <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-sm" aria-hidden focusable="false">
            {RINGS.map((r) => (
              <polygon
                key={r}
                points={axes.map((_, i) => fmt(pt(i, n, R * r))).join(" ")}
                className={`stroke-line ${r === 1 ? "fill-bg" : "fill-none"}`}
                strokeWidth={1}
              />
            ))}
            {axes.map((a, i) => {
              const end = pt(i, n, R);
              return (
                <line
                  key={a.causeTag}
                  x1={CX}
                  y1={CY}
                  x2={end.x}
                  y2={end.y}
                  className="stroke-line"
                  strokeWidth={1}
                  strokeDasharray={known[i] ? undefined : "3 3"}
                />
              );
            })}
            {pairs.map(([i, j]) => (
              <g key={`${i}-${j}`}>
                <polygon points={`${CX},${CY} ${fmt(points[i])} ${fmt(points[j])}`} className="fill-primary/15" />
                <line
                  x1={points[i].x}
                  y1={points[i].y}
                  x2={points[j].x}
                  y2={points[j].y}
                  className="stroke-primary"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              </g>
            ))}
            {axes.map((a, i) =>
              known[i] ? (
                <circle key={a.causeTag} cx={points[i].x} cy={points[i].y} r={4} className="fill-primary stroke-surface" strokeWidth={1.5} />
              ) : null,
            )}
            {axes.map((a, i) => (
              <AxisLabel key={a.causeTag} axis={a} i={i} n={n} />
            ))}
          </svg>
          <table className="sr-only">
            <caption>원인유형별 최선 선택 비율</caption>
            <thead>
              <tr>
                <th scope="col">원인유형</th>
                <th scope="col">최선 선택 비율</th>
                <th scope="col">짚은 장면 / 푼 장면</th>
              </tr>
            </thead>
            <tbody>
              {axes.map((a) => (
                <tr key={a.causeTag}>
                  <th scope="row">{a.label}</th>
                  <td>{a.ratio === null ? "아직 데이터 없음" : `${percent(a.ratio)}%`}</td>
                  <td>{a.ratio === null ? "0" : `${a.best} / ${a.answered}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <figcaption id="profile-caption" className="mt-2 text-caption text-ink-sub">
            {summary.caption}
          </figcaption>
        </figure>
      </Card>
    </section>
  );
}

function AxisLabel({ axis, i, n }: { axis: ProfileAxis; i: number; n: number }) {
  const d = dir(i, n);
  const p = pt(i, n, R + LABEL_GAP);
  const anchor = Math.abs(d.x) < 0.15 ? "middle" : d.x > 0 ? "start" : "end";
  const nameY = d.y < -0.5 ? p.y - 14 : d.y > 0.5 ? p.y + 4 : p.y - 4;
  const has = axis.ratio !== null;
  return (
    <text textAnchor={anchor} fontSize={12}>
      <tspan x={p.x} y={nameY} className={has ? "fill-ink" : "fill-ink-sub"} fontWeight={600}>
        {axis.label}
      </tspan>
      <tspan x={p.x} y={nameY + 14} fontSize={11} className="fill-ink-sub">
        {valueText(axis)}
      </tspan>
    </text>
  );
}
