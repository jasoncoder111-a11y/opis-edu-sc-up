/** 보고서 그림 읽기 포트. 로그인한 사용자 권한(RLS)으로 읽는다. */
import type { EventFigure } from "@/domain/figure";

export interface FigureReader {
  /** OPIS 사건번호로 그림을 읽는다. 로그인 안 했으면 null. */
  listEventFigures(opisEventSeqn: number): Promise<EventFigure[] | null>;
}
