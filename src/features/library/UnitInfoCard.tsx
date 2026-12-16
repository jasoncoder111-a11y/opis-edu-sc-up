import Link from "next/link";
import { reportDocumentOf, reportViewerHref, type OpisEvent } from "@/domain/event";
import { unitInfoRows } from "@/domain/unitInfo";
import { Card } from "@/features/ui";

/**
 * 사건 상세 "이 호기 정보" 접힘 카드 (T3.19, 05_UXUI 5.6, docs/13 5.4절).
 * 호기 고정 정보만 보인다 (사건 결과·교훈 없음). 기준표에 없는 호기면 그리지 않는다.
 */
export function UnitInfoCard({ event }: { event: Pick<OpisEvent, "id" | "unit" | "files"> }) {
  const rows = unitInfoRows(event.unit);
  if (!rows) return null;
  const cover = event.files[0];
  return (
    <Card>
      <details>
        <summary className="min-h-12 cursor-pointer py-3 font-semibold">이 호기 정보</summary>
        <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {rows.map((r) => (
            <div key={r.label} className="contents">
              <dt className="text-ink-sub">{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
        {cover && (
          <p className="mt-3 text-caption">
            {/* 원문 원자로형 표기·출력은 보고서마다 달라 옮기지 않고 원문 표지로 연결한다 (docs/13 5.4절) */}
            <Link
              href={reportViewerHref(event, reportDocumentOf(cover))}
              prefetch={false}
              className="text-primary underline-offset-2 hover:underline"
            >
              원문 표지에서 원자로형 보기
            </Link>
          </p>
        )}
        <p className="mt-2 text-caption text-ink-sub">출처: KINS OPIS 국내 원전 운영 현황</p>
      </details>
    </Card>
  );
}
