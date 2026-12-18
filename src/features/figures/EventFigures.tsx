import { figureReader } from "@/composition.server";
import { ButtonLink, SampleLabel } from "@/features/ui";
import { FigureGallery } from "./FigureViewer";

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
      <FigureGallery figures={figures} />
    </div>
  );
}
