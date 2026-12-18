#!/usr/bin/env node
/**
 * 클라이언트 번들 키 노출 검사 (T8.4, 04_TRD 12절). CI에서 `npm run build` 뒤에만 돈다.
 *   node scripts/check-client-bundle.mjs [.next/static]
 * 브라우저로 내려가는 파일(.next/static)에 서버 전용 키 이름이나 키 모양 문자열이 있으면 실패한다.
 * 키 이름이 보이면 서버 코드가 클라이언트 번들에 섞였다는 뜻이다(값은 CI 빌드에 없으므로 이름으로 잡는다).
 * 찾은 값은 출력하지 않고 파일·종류만 알린다.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** 서버에만 있어야 하는 환경변수 이름 */
export const SERVER_ENV_NAMES = [
  "SUPABASE_SERVICE_ROLE_KEY",
  "OPENROUTER_API_KEY",
  "SUPABASE_DB_URL",
  "BACKUP_PASSPHRASE",
];

/** 실제 키 모양 (이름: 정규식) */
export const KEY_PATTERNS = [
  ["Supabase 비밀 키", /sb_secret_[A-Za-z0-9_-]{10,}/],
  ["OpenRouter 키", /sk-or-v1-[0-9a-f]{20,}/],
  ["비밀번호가 든 Postgres 주소", /postgres(?:ql)?:\/\/[^:/\s"'`@]+:[^@\s"'`$<{]+@/],
  ["GitHub 토큰", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})/],
];

/** 한 파일 내용에서 찾은 문제 종류 (값은 담지 않는다) */
export function findLeaks(content) {
  const found = SERVER_ENV_NAMES.filter((n) => content.includes(n));
  for (const [label, re] of KEY_PATTERNS) if (re.test(content)) found.push(label);
  return found;
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = join(dir, d.name);
    return d.isDirectory() ? walk(p) : /\.(js|mjs|cjs|json|html|txt|map)$/.test(d.name) ? [p] : [];
  });
}

/** 폴더 전체를 본다. [{ file, found }] */
export function scanDir(dir) {
  return walk(dir)
    .map((f) => ({ file: relative(dir, f).replace(/\\/g, "/"), found: findLeaks(readFileSync(f, "utf8")) }))
    .filter((r) => r.found.length > 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.argv[2] ?? ".next/static";
  let ok = false;
  try {
    ok = statSync(dir).isDirectory();
  } catch {
    /* 아래에서 알린다 */
  }
  if (!ok) {
    console.error(`::error::${dir} 폴더가 없습니다. npm run build 뒤에 실행해 주세요.`);
    process.exit(2);
  }
  const problems = scanDir(dir);
  if (problems.length > 0) {
    for (const p of problems) console.error(`::error file=${dir}/${p.file}::클라이언트 번들에 서버 전용 키 흔적: ${p.found.join(", ")}`);
    process.exit(1);
  }
  console.log(`클라이언트 번들 키 노출 검사: 통과 (${dir})`);
}
