/**
 * 구조 규칙 검사 (T8.5, 04_TRD 14절·CLAUDE.md 보안). import 방향은 eslint `no-restricted-imports`가 보고,
 * 여기서는 lint로 보기 어려운 두 가지를 본다.
 * 1. `"use client"` 파일이 (다른 파일을 거쳐서라도) 서버 전용 모듈을 import하지 않는다 → 키·세션 코드가 클라이언트 번들에 들어가지 않는다.
 *    `"use server"` 파일(서버 액션)은 클라이언트에 참조만 넘어가므로 그 너머는 따라가지 않는다.
 *    서버 전용 키를 읽는 파일은 SERVER_ONLY 목록에 없어도 서버 전용으로 본다 (T8.4).
 * 2. 서버 전용 키(서비스 롤·AI 키·DB 주소·토큰)는 `app/api`·`adapters`에서만 읽는다.
 * 빌드 결과(.next/static)에 키 이름·키 모양이 남았는지는 CI에서 scripts/check-client-bundle.mjs가 한 번 더 본다.
 *    공개해도 되는 설정값(NEXT_PUBLIC_*, VERCEL_URL 등)은 어디서 읽어도 된다.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname);
const rel = (f: string) => relative(SRC, f).replace(/\\/g, "/");

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    if (d.isDirectory()) return d.name === "generated" ? [] : walk(p);
    return /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [p] : [];
  });
}

const files = walk(SRC);
const text = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));

/** 값 import만 (type-only import는 번들에 들어가지 않는다) */
function valueImports(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/(?:^|\n)\s*(?:import|export)\s+(type\s+)?([^;]*?)\s+from\s+["']([^"']+)["']/g)) {
    if (!m[1]) out.push(m[3]);
  }
  for (const m of src.matchAll(/(?:^|\n)\s*import\s+["']([^"']+)["']/g)) out.push(m[1]);
  for (const m of src.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) out.push(m[1]);
  return out;
}

function resolveSpec(from: string, spec: string): string | null {
  let base: string;
  if (spec.startsWith("@/")) base = join(SRC, spec.slice(2));
  else if (spec.startsWith(".")) base = resolve(dirname(from), spec);
  else return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    try {
      if (statSync(c).isFile()) return c;
    } catch {
      /* 다음 후보 */
    }
  }
  return null;
}

const directive = (src: string, d: string) => new RegExp(`^\\s*(?:\\/\\/[^\\n]*\\n|\\/\\*[\\s\\S]*?\\*\\/\\s*)*["']${d}["']`).test(src);

/** 서버 전용 키 이름 (서비스 롤·AI 키·DB 주소·토큰·암호). 주석을 뺀 코드에서 찾는다 */
const SERVER_KEY = /SERVICE_ROLE|_API_KEY|SECRET|_TOKEN\b|PASSWORD|PASSPHRASE|_DB_URL/;
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
const readsServerKey = (f: string) => SERVER_KEY.test(stripComments(text.get(f) ?? ""));

/** 클라이언트에 들어가면 안 되는 모듈 (세션 쿠키·서비스 롤·AI 키·서버 조립) */
const SERVER_ONLY = [
  /^next\/headers$/,
  /^@\/composition\.server$/,
  /^@\/adapters\/supabase\/(server|adminSession|ragCache|proxySession)$/,
  /^@\/adapters\/(llm|embedder)\//,
];
/** 목록에 없어도 서버 전용 키를 읽는 파일은 서버 전용이다 (T8.4: 키를 읽는 어댑터가 새로 생겨도 자동으로 막는다) */
const isServerOnly = (spec: string, resolved: string | null) =>
  SERVER_ONLY.some((r) => r.test(spec)) ||
  (resolved !== null &&
    (SERVER_ONLY.some((r) => r.test(`@/${rel(resolved).replace(/\.tsx?$/, "")}`)) || readsServerKey(resolved)));

describe("구조 규칙 (T8.5)", () => {
  it('"use client" 파일은 서버 전용 모듈에 닿지 않는다', () => {
    const problems: string[] = [];
    for (const entry of files.filter((f) => directive(text.get(f)!, "use client"))) {
      const seen = new Set<string>();
      const stack: { file: string; trail: string[] }[] = [{ file: entry, trail: [] }];
      while (stack.length) {
        const { file, trail } = stack.pop()!;
        if (seen.has(file)) continue;
        seen.add(file);
        const src = text.get(file);
        if (src === undefined || (file !== entry && directive(src, "use server"))) continue;
        for (const spec of valueImports(src)) {
          const r = resolveSpec(file, spec);
          const path = [...trail, rel(file)];
          if (isServerOnly(spec, r)) problems.push(`${path.join(" > ")} > ${spec}`);
          else if (r) stack.push({ file: r, trail: path });
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("서버 전용 키는 app/api·adapters에서만 읽는다", () => {
    const allowed = (f: string) => /^(adapters|app\/api)\//.test(rel(f));
    const problems = files.filter((f) => !allowed(f)).filter(readsServerKey).map(rel);
    expect(problems).toEqual([]);
  });

  it("서버 전용 키를 읽는 파일은 위 검사에서 서버 전용으로 잡힌다 (검사 자체 확인)", () => {
    const keyReaders = files.filter(readsServerKey).map(rel);
    // 서비스 롤 키를 직접 읽는 어댑터 (12-18 기준). 목록이 비면 정규식이 깨진 것이다
    expect(keyReaders).toEqual(
      expect.arrayContaining([
        "adapters/supabase/aiProfiles.ts",
        "adapters/supabase/eventCorrections.ts",
        "adapters/supabase/ragCache.ts",
        "adapters/llm/env.ts",
      ]),
    );
    for (const f of keyReaders) expect(isServerOnly("./x", join(SRC, f))).toBe(true);
    expect(isServerOnly("@/domain/result", join(SRC, "domain/result.ts"))).toBe(false);
  });
});
