// data/index.csv → src/generated/events.json (로컬 모드 사건 목록)
// 실행: npm run gen:events  · 일치 여부는 단위 테스트가 확인한다.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { parseIndexCsv } = await import(pathToFileURL(join(root, "src/domain/indexCsv.ts")).href).catch(() => ({}));
if (!parseIndexCsv) {
  console.error("Node 22.6+ 의 --experimental-strip-types 로 실행하세요: npm run gen:events");
  process.exit(1);
}
const events = parseIndexCsv(readFileSync(join(root, "data/index.csv"), "utf8"));
writeFileSync(join(root, "src/generated/events.json"), JSON.stringify(events, null, 2) + "\n");
console.log(`events.json: ${events.length}건`);
