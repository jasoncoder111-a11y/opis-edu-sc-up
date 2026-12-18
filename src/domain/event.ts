/** 사건 원천 데이터 (TRD 4절 events). 순수 타입·규칙만 둔다. */
import { resolveUnit, type ReactorKey } from "./plant";
import type { JobMode, Scenario } from "./scenario";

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
  /**
   * 고장원인: OPIS 「사고·고장 검색」 목록의 원인 칸 그대로("인적 오류"·"기계 결함"·"전기 결함"·"계측 결함"·"외부 영향"·"기타").
   * 사건 하나에 값 하나. 구조화 원인마다 붙는 원인유형 태그(CAUSE_TAGS)와는 다른 개념이다. index.csv에 값이 없으면 null
   */
  failureCause: string | null;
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
  /** 노형 5종 중 하나 (docs/13 4.3절). 호기가 기준표에 없는 사건은 빠진다 */
  reactor?: ReactorKey;
  /**
   * 발전소 선택지 키 (plant.ts `plantChoices()`의 key, 예: hanbit-2 — 나눈 선택지면 `<발전소 id>:<호기 이름들>`).
   * 호기가 기준표에 없는 사건은 빠진다
   */
  plant?: string;
  query?: string;
}

/** 호기가 발전소 선택지에 드는지. 키가 `<발전소 id>:<호기 이름들>`이면 그 호기들만 */
function inPlantChoice(unit: string, key: string): boolean {
  const hit = resolveUnit(unit);
  if (!hit) return false;
  const [plantId, names] = key.split(":");
  return hit.plant.id === plantId && (!names || names.split(",").includes(hit.unit.name));
}

export function filterEvents(events: OpisEvent[], f: EventFilter): OpisEvent[] {
  const q = f.query?.trim().toLowerCase();
  return events.filter(
    (e) =>
      (!f.grade1 || e.inesGrade >= 1) &&
      (!f.safetyCulture || e.safetyCultureUpgrade) &&
      (!f.unit || e.unit === f.unit) &&
      (!f.reactor || resolveUnit(e.unit)?.unit.reactor === f.reactor) &&
      (!f.plant || inPlantChoice(e.unit, f.plant)) &&
      (!q || e.title.toLowerCase().includes(q) || e.unit.toLowerCase().includes(q)),
  );
}

/** 사건 id → 학습자가 볼 수 있는 시나리오의 직무들 (라이브러리 "내 직무" 칩, T3.4). 서버에서 만들어 화면에 넘긴다 */
export type EventJobs = Record<string, JobMode[]>;

/** 학습자에게 보이는 시나리오(저장소 예시 + 게시본)에서 사건별 직무를 모은다. 게시 여부는 읽는 쪽(ContentReader)이 이미 거른다 */
export function eventJobsOf(scenarios: Pick<Scenario, "eventId" | "jobMode">[]): EventJobs {
  const jobs: EventJobs = {};
  for (const s of scenarios) {
    const list = (jobs[s.eventId] ??= []);
    if (!list.includes(s.jobMode)) list.push(s.jobMode);
  }
  return jobs;
}

/** "내 직무": 그 직무 시나리오가 있는 사건만 (05_UXUI 5.6, 03_PRD F-LIB-02 직무 관련성) */
export function filterByJob<E extends Pick<OpisEvent, "id">>(events: E[], jobs: EventJobs, job: JobMode): E[] {
  return events.filter((e) => jobs[e.id]?.includes(job));
}

/** 최신 사건이 먼저 오도록 정렬 */
export function sortByDateDesc(events: OpisEvent[]): OpisEvent[] {
  return [...events].sort((a, b) =>
    a.eventDate === b.eventDate
      ? b.opisEventSeqn - a.opisEventSeqn
      : b.eventDate.localeCompare(a.eventDate),
  );
}

/** 문자열 → 결정적 정수 (오늘의 사건·주 안의 날 고르기) */
export function dateHash(s: string): number {
  return [...s].reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) >>> 0, 7);
}

/** 날짜 문자열을 근거로 결정적으로 고르는 "오늘의 사건" (무작위성 없이 테스트 가능) */
export function eventOfTheDay(events: OpisEvent[], isoDate: string): OpisEvent | undefined {
  if (events.length === 0) return undefined;
  const n = dateHash(isoDate);
  return sortByDateDesc(events)[n % events.length];
}

/** 원문 PDF 종류. 사건마다 조사보고서·등급평가가 하나씩 있다 (data/index.csv 파일 칸) */
export type ReportDocument = "investigation" | "grade";

export const REPORT_DOCUMENTS: readonly ReportDocument[] = ["investigation", "grade"];

export function isReportDocument(v: string): v is ReportDocument {
  return (REPORT_DOCUMENTS as readonly string[]).includes(v);
}

/** 원문 파일 이름 → 종류 ("조사보고서"가 들어가면 조사보고서, 그 밖의 PDF는 등급평가) */
export function reportDocumentOf(file: string): ReportDocument {
  return file.includes("조사보고서") ? "investigation" : "grade";
}

/** 사건 상세 원문 탭·보고서 보기 머리말에 쓰는 이름 */
export const REPORT_DOC_TITLE: Record<ReportDocument, string> = { investigation: "사건조사보고서", grade: "등급평가" };

/**
 * 원문 PDF를 실제로 내려받는 주소 (보고서 보기가 pdf.js로 읽고, "원본 PDF 내려받기"가 가리킨다).
 * 지금은 공개 저장소 main의 data/reports를 raw.githubusercontent.com(CORS `*`)에서 읽는다.
 * 04_TRD 5절 권한표의 계획(documents Storage, 게시된 사건만 서명 URL)으로 옮기면 이 함수 하나만 바꾼다.
 */
const REPORTS_RAW = "https://raw.githubusercontent.com/jasoncoder111-a11y/opis-edu-sc-up/main/data/reports";

export function reportSourceUrl(e: Pick<OpisEvent, "id" | "eventDate">, file: string): string {
  return `${REPORTS_RAW}/${e.eventDate.slice(0, 4)}/${encodeURIComponent(e.id)}/${encodeURIComponent(file)}`;
}

/**
 * 앱 안 보고서 보기 주소 `/events/[id]/report/[doc]?page=N` (사건 상세 원문 탭·AI 조사관 출처 칩·ⓘ 근거 쪽).
 * 쪽이 없거나 1보다 작으면 첫 쪽부터.
 */
export function reportViewerHref(e: Pick<OpisEvent, "id">, document: ReportDocument, page?: number): string {
  const base = `/events/${encodeURIComponent(e.id)}/report/${document}`;
  return page && Number.isInteger(page) && page > 1 ? `${base}?page=${page}` : base;
}

/** `?page=` 값 → 1 이상의 정수 쪽. 이상하면 1 (문서 쪽 수를 넘으면 보기가 마지막 쪽으로 맞춘다) */
export function parseReportPage(v: string | null | undefined): number {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}
