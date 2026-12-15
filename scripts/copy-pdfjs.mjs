// pdf.js 작업자(worker)·wasm 디코더를 public/pdfjs/로 복사한다 (보고서 보기, 04_TRD 라우트 표).
// 번들러가 아닌 정적 파일로 두어 pdfjs-dist 판과 항상 같게 맞추고, 보고서 보기 화면에서만 내려받게 한다.
// 실행: npm run build·dev 전에 자동(prebuild·predev). 결과물은 커밋하지 않는다(.gitignore).
import { cpSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules/pdfjs-dist");
const out = join(root, "public/pdfjs");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "wasm"), { recursive: true });
// 구형 모바일 브라우저까지 받도록 legacy 빌드 (화면 쪽 import와 같은 빌드여야 한다)
cpSync(join(src, "legacy/build/pdf.worker.min.mjs"), join(out, "pdf.worker.min.mjs"));
cpSync(join(src, "LICENSE"), join(out, "LICENSE"));
// JPEG2000(openjpeg)·JBIG2·색 관리(qcms) 그림 디코더. 스크립트 실행용 quickjs는 쓰지 않아 뺀다
for (const f of readdirSync(join(src, "wasm"))) {
  if (/^(openjpeg|jbig2|qcms)|LICENSE/i.test(f) && !/QUICKJS/i.test(f)) cpSync(join(src, "wasm", f), join(out, "wasm", f));
}
console.log("pdfjs: public/pdfjs 준비 완료");
