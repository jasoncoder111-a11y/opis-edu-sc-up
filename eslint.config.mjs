import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";


/**
 * 계층 규칙 (04_TRD 14절, T8.5): domain(순수) ← ports ← adapters, 조립은 composition.ts·composition.server.ts·composition.client.ts(브라우저).
 * 금지된 방향의 import를 lint 단계에서 막는다. 테스트 파일은 fake 어댑터·원천 JSON을 쓸 수 있어 features만 예외로 둔다.
 */
const layer = (files, group, message, ignores = []) => ({
  files,
  ignores,
  rules: { "no-restricted-imports": ["error", { patterns: [{ group, message }] }] },
});
const OUTER = ["@/adapters/*", "@/features/*", "@/app/*", "@/composition*", "@supabase/*"];

const layering = [
  layer(
    ["src/domain/**"],
    [...OUTER, "@/ports/*", "@/content-types/*", "next", "next/*", "react", "react-dom", "react/*"],
    "domain은 순수 함수·타입만 둔다 (React·Next·외부 서비스·포트 금지, 04_TRD 14.1).",
  ),
  layer(
    ["src/ports/**"],
    [...OUTER, "@/content-types/*", "next", "next/*", "react", "react-dom", "react/*"],
    "ports는 domain 타입만 쓰는 인터페이스다 (04_TRD 14.3).",
  ),
  layer(
    ["src/content-types/**"],
    [...OUTER, "next/headers"],
    "content-types는 domain·registry만 쓴다. 외부 서비스는 composition에서 주입한다 (04_TRD 14.2 OCP).",
  ),
  layer(
    ["src/adapters/**"],
    ["@/features/*", "@/app/*", "@/composition*", "@/content-types/*"],
    "adapters는 ports·domain만 안다. 화면·조립 코드를 import하지 않는다 (04_TRD 14.2 DIP).",
  ),
  layer(
    ["src/features/**"],
    ["@/adapters/*", "@supabase/*", "@/app/*"],
    "features는 어댑터·app을 직접 쓰지 않는다. 포트 구현은 composition.ts·composition.server.ts·composition.client.ts에서, 서버 액션은 features의 \"use server\" 모듈이나 app 페이지가 넘긴 props로 쓴다.",
    ["src/features/**/*.test.ts"],
  ),
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...layering,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // pdf.js 작업자·wasm 복사본 (scripts/copy-pdfjs.mjs)
    "public/pdfjs/**",
    // 에이전트 작업 폴더(git worktree) — 저장소 사본이라 검사하면 몇 배로 느려지고 멈춘다
    ".claude/**",
  ]),
]);

export default eslintConfig;
