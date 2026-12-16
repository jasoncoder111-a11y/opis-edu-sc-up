import type { OpisEvent } from "./event";

/** data/index.csv 한 줄을 OpisEvent로 바꾼다. 따옴표 없는 단순 CSV 형식을 가정한다. */
export function parseIndexCsv(text: string): OpisEvent[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim() !== "");
  const [header, ...rows] = lines;
  const cols = header.split(",");
  const idx = (name: string) => {
    const i = cols.indexOf(name);
    if (i < 0) throw new Error(`index.csv 헤더에 '${name}' 열이 없습니다`);
    return i;
  };
  const c = {
    date: idx("사건발생일"),
    time: idx("시각"),
    unit: idx("호기"),
    title: idx("사건명"),
    grade: idx("등급"),
    culture: idx("안전문화결여_등급상향"),
    agenda: idx("안건번호"),
    seqn: idx("OPIS_eventSeqn"),
    folder: idx("폴더"),
    files: idx("파일"),
    failureCause: idx("고장원인"),
  };
  return rows.map((line) => {
    const v = line.split(",");
    const grade = Number.parseInt(v[c.grade], 10);
    return {
      id: v[c.folder],
      opisEventSeqn: Number.parseInt(v[c.seqn], 10),
      eventDate: v[c.date],
      eventTime: v[c.time] || null,
      unit: v[c.unit],
      title: v[c.title],
      inesGrade: Number.isNaN(grade) ? 0 : grade,
      safetyCultureUpgrade: v[c.culture] === "1",
      agendaNo: v[c.agenda],
      files: v[c.files] ? v[c.files].split(";") : [],
      failureCause: v[c.failureCause]?.trim() || null,
      status: "published",
    };
  });
}
