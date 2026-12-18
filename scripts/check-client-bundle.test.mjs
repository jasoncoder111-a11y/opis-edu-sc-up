import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findLeaks, scanDir } from "./check-client-bundle.mjs";

// 테스트용 가짜 값은 조각을 이어 붙여 만든다 (저장소 비밀 검사기가 진짜 키로 오인하지 않게)
const fakeOpenRouter = "sk-or-" + "v1-" + "0123456789abcdef".repeat(2);
const fakeSbSecret = "sb_" + "secret_" + "abcdefghijKLMNOP";
const fakePg = "postgresql://" + "postgres.ref:" + "pw123" + "@aws-0-x.pooler.supabase.com:5432/postgres";

describe("클라이언트 번들 키 노출 검사 (T8.4)", () => {
  it("서버 전용 환경변수 이름을 찾는다", () => {
    expect(findLeaks('var k=process.env.SUPABASE_SERVICE_ROLE_KEY;')).toEqual(["SUPABASE_SERVICE_ROLE_KEY"]);
    expect(findLeaks('e.OPENROUTER_API_KEY')).toEqual(["OPENROUTER_API_KEY"]);
    expect(findLeaks('"SUPABASE_DB_URL"')).toEqual(["SUPABASE_DB_URL"]);
  });

  it("키 모양 문자열을 찾되 값은 돌려주지 않는다", () => {
    const found = findLeaks(`a="${fakeOpenRouter}";b="${fakeSbSecret}";c="${fakePg}"`);
    expect(found).toEqual(["Supabase 비밀 키", "OpenRouter 키", "비밀번호가 든 Postgres 주소"]);
    expect(found.join(" ")).not.toContain("0123456789abcdef");
  });

  it("공개 설정·라이브러리 문자열은 통과한다", () => {
    expect(findLeaks('process.env.NEXT_PUBLIC_SUPABASE_URL;process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY')).toEqual([]);
    // supabase-js가 키 종류를 앞머리로만 검사하는 경우
    expect(findLeaks('k.startsWith("sb_secret_")')).toEqual([]);
    expect(findLeaks('"postgresql://postgres:@localhost"')).toEqual([]);
  });

  describe("폴더 검사", () => {
    let dir = "";
    afterEach(() => rmSync(dir, { recursive: true, force: true }));

    it("문제 있는 파일만 상대 경로로 알린다", () => {
      dir = mkdtempSync(join(tmpdir(), "bundle-"));
      mkdirSync(join(dir, "chunks"));
      writeFileSync(join(dir, "chunks", "ok.js"), "console.log(process.env.NEXT_PUBLIC_SITE_URL)");
      writeFileSync(join(dir, "chunks", "bad.js"), "x(process.env.SUPABASE_SERVICE_ROLE_KEY)");
      writeFileSync(join(dir, "chunks", "skip.png"), "SUPABASE_SERVICE_ROLE_KEY");
      expect(scanDir(dir)).toEqual([{ file: "chunks/bad.js", found: ["SUPABASE_SERVICE_ROLE_KEY"] }]);
    });
  });
});
