import { describe, expect, it } from "vitest";
import {
  connectionTestKind,
  parseAiProfileInput,
  parseApiKey,
  parseBaseUrl,
  sortAiProfiles,
  toAiProfile,
  toAiProfileRow,
} from "./aiProfile";

const base = {
  name: " 오픈라우터 무료 ",
  providerType: "external",
  baseUrl: "https://openrouter.ai/api/v1/",
  model: "meta/llama:free",
  purposes: ["rag", "generate", "nope"],
  priority: "10",
  dailyLimit: "",
  enabled: "on",
};

describe("parseAiProfileInput", () => {
  it("폼 값을 정리해 받는다 (용도는 정해진 순서, 끝 / 제거, 한도 비면 null)", () => {
    const r = parseAiProfileInput(base);
    expect(r).toEqual({
      ok: true,
      value: {
        name: "오픈라우터 무료",
        providerType: "external",
        baseUrl: "https://openrouter.ai/api/v1",
        model: "meta/llama:free",
        purposes: ["generate", "rag"],
        priority: 10,
        dailyLimit: null,
        enabled: true,
      },
    });
  });
  it("우선순위가 비면 기본 100, 체크 해제면 꺼짐", () => {
    const r = parseAiProfileInput({ ...base, priority: "", enabled: null, dailyLimit: "200" });
    expect(r.ok && r.value).toMatchObject({ priority: 100, enabled: false, dailyLimit: 200 });
  });
  it.each([
    [{ name: "" }, "이름"],
    [{ providerType: "cloud" }, "유형"],
    [{ baseUrl: "ftp://x" }, "Base URL"],
    [{ model: "a b" }, "모델명"],
    [{ purposes: [] }, "용도"],
    [{ priority: "-1" }, "우선순위"],
    [{ priority: "1.5" }, "우선순위"],
    [{ dailyLimit: "0" }, "일일 한도"],
  ])("잘못된 값은 거절 %o", (patch, word) => {
    const r = parseAiProfileInput({ ...base, ...patch });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain(word);
  });
});

describe("parseBaseUrl", () => {
  it("사내망 http 주소도 받는다", () => {
    expect(parseBaseUrl("http://10.0.0.5:8000/v1")).toBe("http://10.0.0.5:8000/v1");
  });
  it("아이디·비밀번호·쿼리·조각이 든 주소는 거절 (키를 주소에 넣는 실수 방지)", () => {
    expect(parseBaseUrl("https://user:pw@x.test/v1")).toBeNull();
    expect(parseBaseUrl("https://x.test/v1?key=abc")).toBeNull();
    expect(parseBaseUrl("https://x.test/v1#a")).toBeNull();
    expect(parseBaseUrl("javascript:alert(1)")).toBeNull();
    expect(parseBaseUrl("")).toBeNull();
  });
});

describe("parseApiKey", () => {
  it("비어 있으면 null = 기존 키 그대로", () => {
    expect(parseApiKey("  ")).toEqual({ ok: true, value: null });
    expect(parseApiKey(null)).toEqual({ ok: true, value: null });
  });
  it("앞뒤 공백은 떼고, 가운데 공백·너무 긴 값은 거절", () => {
    expect(parseApiKey(" sk-abc ")).toEqual({ ok: true, value: "sk-abc" });
    expect(parseApiKey("sk a").ok).toBe(false);
    expect(parseApiKey("x".repeat(501)).ok).toBe(false);
  });
  it("오류 문구에 입력한 키가 들어가지 않는다", () => {
    const r = parseApiKey("sk-secret value");
    expect(!r.ok && r.message).not.toContain("sk-secret");
  });
});

describe("connectionTestKind", () => {
  it("임베딩만 하는 프로필은 embedding, 그 밖은 chat", () => {
    expect(connectionTestKind(["embedding"])).toBe("embedding");
    expect(connectionTestKind(["embedding", "rag"])).toBe("chat");
    expect(connectionTestKind(["vision"])).toBe("chat");
  });
});

describe("sortAiProfiles", () => {
  it("켜진 것 → 우선순위 → 이름", () => {
    const list = [
      { name: "다", enabled: false, priority: 1 },
      { name: "나", enabled: true, priority: 20 },
      { name: "가", enabled: true, priority: 20 },
      { name: "라", enabled: true, priority: 5 },
    ];
    expect(sortAiProfiles(list).map((p) => p.name)).toEqual(["라", "가", "나", "다"]);
  });
});

describe("toAiProfile · toAiProfileRow", () => {
  it("비밀 id는 있는지만 남기고 값은 버린다", () => {
    const p = toAiProfile({
      id: "a",
      name: "n",
      provider_type: "internal",
      base_url: "http://x",
      model: "m",
      purpose: ["vision", "zzz"],
      priority: 3,
      daily_limit: null,
      enabled: true,
      vault_secret_id: "00000000-0000-0000-0000-000000000001",
    });
    expect(p).toEqual({
      id: "a",
      name: "n",
      providerType: "internal",
      baseUrl: "http://x",
      model: "m",
      purposes: ["vision"],
      priority: 3,
      dailyLimit: null,
      enabled: true,
      hasKey: true,
    });
    expect(JSON.stringify(p)).not.toContain("00000000-0000-0000-0000-000000000001");
    expect(toAiProfile({ id: "b", vault_secret_id: null }).hasKey).toBe(false);
  });
  it("저장 행에는 vault_secret_id가 없다 (열 권한으로도 막힘)", () => {
    const r = parseAiProfileInput(base);
    if (!r.ok) throw new Error("parse");
    expect(Object.keys(toAiProfileRow(r.value))).not.toContain("vault_secret_id");
  });
});
