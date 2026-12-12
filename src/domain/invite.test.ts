import { describe, expect, it } from "vitest";
import { inviteStatus, parseEmail, parseEmailDomain, parseInviteRole } from "./invite";

describe("parseEmail", () => {
  it("공백을 떼고 소문자로 맞춘다", () => {
    expect(parseEmail("  Hong.Gil-Dong@KHNP.co.kr ")).toBe("hong.gil-dong@khnp.co.kr");
    expect(parseEmail("a+tag@example.com")).toBe("a+tag@example.com");
  });
  it("형식이 틀리면 null", () => {
    expect(parseEmail("")).toBeNull();
    expect(parseEmail("no-at.example.com")).toBeNull();
    expect(parseEmail("@example.com")).toBeNull();
    expect(parseEmail("a@b")).toBeNull();
    expect(parseEmail("a b@example.com")).toBeNull();
    expect(parseEmail("a@exa mple.com")).toBeNull();
    expect(parseEmail("a@-bad.com")).toBeNull();
    expect(parseEmail(`${"a".repeat(65)}@example.com`)).toBeNull();
    expect(parseEmail(null)).toBeNull();
  });
});

describe("parseEmailDomain", () => {
  it("도메인 형식을 받아 소문자로 맞춘다", () => {
    expect(parseEmailDomain("example.co.kr")).toBe("example.co.kr");
    expect(parseEmailDomain(" @KHNP.co.kr ")).toBe("khnp.co.kr");
    expect(parseEmailDomain("mail-1.example.com")).toBe("mail-1.example.com");
  });
  it("형식이 틀리면 null", () => {
    expect(parseEmailDomain("localhost")).toBeNull();
    expect(parseEmailDomain("example.")).toBeNull();
    expect(parseEmailDomain(".example.com")).toBeNull();
    expect(parseEmailDomain("exa mple.com")).toBeNull();
    expect(parseEmailDomain("user@example.com")).toBeNull();
    expect(parseEmailDomain("-bad.com")).toBeNull();
    expect(parseEmailDomain("example.c")).toBeNull();
    expect(parseEmailDomain("https://example.com")).toBeNull();
    expect(parseEmailDomain(undefined)).toBeNull();
  });
});

describe("parseInviteRole", () => {
  it("정해진 세 역할만 받는다", () => {
    expect(parseInviteRole("learner")).toBe("learner");
    expect(parseInviteRole("reviewer")).toBe("reviewer");
    expect(parseInviteRole("admin")).toBe("admin");
    expect(parseInviteRole("owner")).toBeNull();
    expect(parseInviteRole("Admin")).toBeNull();
    expect(parseInviteRole(null)).toBeNull();
  });
});

describe("inviteStatus", () => {
  it("가입 시각이 있으면 수락, 없으면 대기", () => {
    expect(inviteStatus(null)).toBe("대기");
    expect(inviteStatus("2026-12-12T00:00:00Z")).toBe("수락");
  });
});
