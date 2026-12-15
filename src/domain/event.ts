/** 사건 원천 데이터 (TRD 4절 events). 순수 타입·규칙만 둔다. */
export type ContentStatus = "draft" | "review" | "published";

export interface OpisEvent {
  id: string; // 폴더명과 같은 안정 키: YYYY-MM-DD_호기
  opisEventSeqn: number;
  eventDate: string; // YYYY-MM-DD
  eventTime: string | null; // HH:MM
  unit: string;
  title: string;
  inesGrade: number;
  safetyCultureUpgrade: boolean;
  agendaNo: string;
  files: string[];
  status: ContentStatus;
}

/**
 * 관리자가 사건 관리(T6.2)에서 보정한 값. 서버 events 표의 게시된 사건만 온다.
 * 보정 대상은 안전문화 결여 상향 여부 하나 — 제목·등급 등 원천 값은 index.csv 그대로 둔다.
 */
export interface EventCorrection {
  id: string; // events.source_folder = 앱 사건 id
  safetyCultureUpgrade: boolean;
}

/** 저장소 사건 목록에 서버 보정 값을 덮어쓴다. 보정이 없는 사건·서버에 없는 사건은 그대로 (목록에서 빼지 않는다) */
export function applyEventCorrections(events: OpisEvent[], corrections: EventCorrection[]): OpisEvent[] {
  if (corrections.length === 0) return events;
  const byId = new Map(corrections.map((c) => [c.id, c.safetyCultureUpgrade]));
  return events.map((e) => {
    const sc = byId.get(e.id);
    return sc === undefined || sc === e.safetyCultureUpgrade ? e : { ...e, safetyCultureUpgrade: sc };
  });
}

export type CardRarity = "rare" | "common";

/** 희귀 카드 = 1등급 이상 또는 안전문화 결여로 등급 상향 (UX 6절, T5.3). */
export function cardRarity(e: Pick<OpisEvent, "inesGrade" | "safetyCultureUpgrade">): CardRarity {
  return e.inesGrade >= 1 || e.safetyCultureUpgrade ? "rare" : "common";
}

export interface EventFilter {
  grade1?: boolean;
  safetyCulture?: boolean;
  unit?: string;
  query?: string;
}

export function filterEvents(events: OpisEvent[], f: EventFilter): OpisEvent[] {
  const q = f.query?.trim().toLowerCase();
  return events.filter(
    (e) =>
      (!f.grade1 || e.inesGrade >= 1) &&
      (!f.safetyCulture || e.safetyCultureUpgrade) &&
      (!f.unit || e.unit === f.unit) &&
      (!q || e.title.toLowerCase().includes(q) || e.unit.toLowerCase().includes(q)),
  );
}

/** 최신 사건이 먼저 오도록 정렬 */
export function sortByDateDesc(events: OpisEvent[]): OpisEvent[] {
  return [...events].sort((a, b) =>
    a.eventDate === b.eventDate
      ? b.opisEventSeqn - a.opisEventSeqn
      : b.eventDate.localeCompare(a.eventDate),
  );
}

/** 날짜 문자열을 근거로 결정적으로 고르는 "오늘의 사건" (무작위성 없이 테스트 가능) */
export function eventOfTheDay(events: OpisEvent[], isoDate: string): OpisEvent | undefined {
  if (events.length === 0) return undefined;
  const n = [...isoDate].reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) >>> 0, 7);
  return sortByDateDesc(events)[n % events.length];
}

const REPORTS_BLOB = "https://github.com/jasoncoder111-a11y/opis-edu-sc-up/blob/main/data/reports";

/** 저장소에 있는 원문 PDF 주소 (사건 상세 원문 탭·ⓘ 출처 패널) */
export function reportFileUrl(e: Pick<OpisEvent, "id" | "eventDate">, file: string): string {
  return `${REPORTS_BLOB}/${e.eventDate.slice(0, 4)}/${encodeURIComponent(e.id)}/${encodeURIComponent(file)}`;
}
