import { describe, expect, it } from "vitest";
import { adminNavItems, canAccess, isActiveAdminPath, staffRole } from "./adminNav";

describe("staffRole", () => {
  it("관리자 검사가 먼저다", () => {
    expect(staffRole(true, true)).toBe("admin");
    expect(staffRole(true, false)).toBe("admin");
  });
  it("스태프이지만 관리자가 아니면 검수자", () => {
    expect(staffRole(false, true)).toBe("reviewer");
  });
  it("둘 다 아니면 null (학습자·비로그인·로컬 모드)", () => {
    expect(staffRole(false, false)).toBeNull();
  });
});

describe("canAccess", () => {
  it("관리자는 모든 화면", () => {
    expect(canAccess("admin", "admin")).toBe(true);
    expect(canAccess("admin", "staff")).toBe(true);
  });
  it("검수자는 스태프 화면만", () => {
    expect(canAccess("reviewer", "staff")).toBe(true);
    expect(canAccess("reviewer", "admin")).toBe(false);
  });
  it("권한 없으면 아무 화면도 아님", () => {
    expect(canAccess(null, "staff")).toBe(false);
    expect(canAccess(null, "admin")).toBe(false);
  });
});

describe("adminNavItems", () => {
  const hrefs = (role: Parameters<typeof adminNavItems>[0]) => adminNavItems(role).map((i) => i.href);

  it("관리자는 지금 있는 관리자 화면 8개를 모두 본다", () => {
    expect(hrefs("admin")).toEqual(["/admin/invites", "/admin/users", "/admin/events", "/admin/figures", "/admin/ai-profiles", "/admin/ai-usage", "/admin/scenarios", "/admin/structure"]);
  });
  it("검수자는 시나리오·사건 분석 검수만 (초대 관리·사용자 역할·사건 관리·그림 검수·AI 프로필·AI 사용량은 관리자만)", () => {
    expect(hrefs("reviewer")).toEqual(["/admin/scenarios", "/admin/structure"]);
  });
  it("권한 없으면 메뉴가 없다", () => {
    expect(adminNavItems(null)).toEqual([]);
  });
});

describe("isActiveAdminPath", () => {
  it("같은 경로와 하위 경로는 현재 메뉴", () => {
    expect(isActiveAdminPath("/admin/scenarios", "/admin/scenarios")).toBe(true);
    expect(isActiveAdminPath("/admin/scenarios/x", "/admin/scenarios")).toBe(true);
  });
  it("이름이 앞부분만 같은 경로는 아니다", () => {
    expect(isActiveAdminPath("/admin/scenariosx", "/admin/scenarios")).toBe(false);
    expect(isActiveAdminPath("/admin/figures", "/admin/scenarios")).toBe(false);
  });
});
