/** 사건 소스 포트 (OPIS 외 해외 OE·사내 보고서 확장 대비, TRD 14.3). */
export interface EventRef {
  sourceId: string;
  externalId: string;
  title: string;
  occurredOn: string;
}
export interface RawDoc {
  kind: "investigation" | "grade";
  fileName: string;
  bytes: Uint8Array;
}
export interface EventSource {
  id: string;
  listNew(since: Date): Promise<EventRef[]>;
  fetchDocuments(ref: EventRef): Promise<RawDoc[]>;
}
