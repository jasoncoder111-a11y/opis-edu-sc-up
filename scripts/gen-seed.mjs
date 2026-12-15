// data/index.csv → supabase/seed.sql (사건 35건 + 문서 70건)
// supabase db reset(로컬)에서만 실행되는 시드다. 운영 DB 적재는 파이프라인(T2.2)이 맡는다.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { parseIndexCsv } = await import(pathToFileURL(join(root, "src/domain/indexCsv.ts")).href);
const events = parseIndexCsv(readFileSync(join(root, "data/index.csv"), "utf8"));
const q = (v) => (v == null ? "null" : `'${String(v).replaceAll("'", "''")}'`);

const lines = [
  "-- 자동 생성: npm run gen:seed (직접 수정하지 마세요)",
  "insert into public.events (opis_event_seqn, source_folder, event_date, event_time, unit, title, ines_grade, safety_culture_upgrade, agenda_no, status) values",
  events
    .map(
      (e) =>
        `  (${e.opisEventSeqn}, ${q(e.id)}, ${q(e.eventDate)}, ${q(e.eventTime)}, ${q(e.unit)}, ${q(e.title)}, ${e.inesGrade}, ${e.safetyCultureUpgrade}, ${q(e.agendaNo)}, 'published')`,
    )
    .join(",\n") + "\non conflict (opis_event_seqn) do nothing;",
  "",
  "insert into public.documents (event_id, kind, storage_path)",
  "select e.id, d.kind, d.path from (values",
  events
    .flatMap((e) =>
      e.files.map((f) => {
        const kind = f.includes("조사보고서") ? "investigation" : "grade";
        return `  (${e.opisEventSeqn}, '${kind}', ${q(`reports/${e.eventDate.slice(0, 4)}/${e.id}/${f}`)})`;
      }),
    )
    .join(",\n"),
  ") as d(seqn, kind, path) join public.events e on e.opis_event_seqn = d.seqn",
  "on conflict (event_id, kind) do nothing;",
  "",
];
writeFileSync(join(root, "supabase/seed.sql"), lines.join("\n"));
console.log(`seed.sql: 사건 ${events.length}건, 문서 ${events.reduce((n, e) => n + e.files.length, 0)}건`);
