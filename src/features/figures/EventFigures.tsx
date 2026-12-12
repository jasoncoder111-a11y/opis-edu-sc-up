import { figureReader } from "@/composition.server";
import { ButtonLink, SampleLabel } from "@/features/ui";

/** 사건 상세의 보고서 그림. 세션을 읽으므로 Suspense 안에서 쓴다. */
export async function EventFigures({ opisEventSeqn, eventId }: { opisEventSeqn: number; eventId: string }) {
  if (!figureReader) {
    return <p className="text-ink-sub">보고서에서 추출·검수한 내용이 이곳에 들어와요 (콘텐츠 파이프라인 준비 중).</p>;
  }
  const figures = await figureReader.listEventFigures(opisEventSeqn);
  if (figures === null) {
    return (
      <div className="flex items-center justify-between gap-3">
        <p className="text-ink-sub">로그인하면 보고서 그림을 볼 수 있어요.</p>
        <ButtonLink href={`/login?next=${encodeURIComponent(`/events/${eventId}`)}`}>로그인</ButtonLink>
      </div>
    );
  }
  if (figures.length === 0) return <p className="text-ink-sub">이 사건의 그림은 검수 후 열려요.</p>;
  return (
    <div className="space-y-3">
      {figures.some((f) => !f.reviewed) && <SampleLabel />}
      <ul className="grid grid-cols-2 gap-3">
        {figures.map((f) => (
          <li key={f.id} className="space-y-1">
            <a href={f.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-card border border-line bg-white">
              {/* 서명 URL은 1시간마다 바뀌어 next/image 최적화를 쓰지 않는다 */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={f.url}
                alt={f.caption ?? `보고서 ${f.page ?? ""}쪽 그림`}
                loading="lazy"
                className="aspect-[4/3] w-full object-contain"
                style={f.rotation ? { transform: `rotate(${f.rotation}deg)` } : undefined}
              />
            </a>
            <p className="text-caption text-ink-sub">
              {f.page ? `${f.page}쪽` : ""} {f.figureNo ?? ""} {f.caption ?? ""}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
