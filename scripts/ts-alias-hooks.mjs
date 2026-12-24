/**
 * 수동 스크립트(scripts/*.ts)를 Node로 바로 돌리기 위한 해석 훅. 앱 코드의 `@/…` 별칭과 확장자 없는 상대 경로를 src의 .ts로 잇는다.
 * 쓰는 법: node --import ./scripts/ts-alias-hooks.mjs scripts/rag_eval.ts
 * Node 22.18 이상(.ts 타입 제거 기본 켜짐, module.registerHooks)이 필요하다. 빌드·CI에서는 쓰지 않는다.
 */
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const SRC = fileURLToPath(new URL("../src/", import.meta.url));

function findFile(base) {
  for (const ext of ["", ".ts", ".tsx", "/index.ts"]) {
    const p = base + ext;
    if (existsSync(p) && statSync(p).isFile()) return p;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    let base = null;
    if (specifier.startsWith("@/")) base = SRC + specifier.slice(2);
    else if (/^\.\.?\//.test(specifier) && context.parentURL?.endsWith(".ts")) base = fileURLToPath(new URL(specifier, context.parentURL));
    const file = base ? findFile(base) : null;
    return nextResolve(file ? pathToFileURL(file).href : specifier, context);
  },
  // package.json에 "type"이 없어 생기는 형식 추측 경고를 없앤다: 저장소의 .ts는 모두 ES 모듈이다
  load(url, context, nextLoad) {
    return nextLoad(url, url.endsWith(".ts") ? { ...context, format: "module-typescript" } : context);
  },
});
