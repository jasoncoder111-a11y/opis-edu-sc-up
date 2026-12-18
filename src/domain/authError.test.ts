import { describe, expect, it } from "vitest";
import { describeAuthError, logSafeOtpType } from "./authError";

describe("describeAuthError", () => {
  it("Supabase 오류의 이름·상태·코드·문구를 한 줄로 만든다", () => {
    const error = Object.assign(new Error("invalid flow state, no valid flow state found"), {
      name: "AuthApiError",
      status: 404,
      code: "flow_state_not_found",
    });
    expect(describeAuthError(error)).toBe(
      "name=AuthApiError status=404 code=flow_state_not_found message=invalid flow state, no valid flow state found",
    );
  });

  it("메일 주소와 긴 토큰은 가린다", () => {
    const line = describeAuthError({ message: "user someone@example.com token abcdefghijklmnopqrstuvwxyz0123" });
    expect(line).toBe("message=user <email> token <token>");
  });

  it("객체가 아니어도 실패하지 않는다", () => {
    expect(describeAuthError(undefined)).toBe("unknown=undefined");
    expect(describeAuthError({})).toBe("unknown");
  });
});

describe("logSafeOtpType (T8.4)", () => {
  it("정상 종류는 그대로, 이상한 값은 invalid로 남긴다", () => {
    expect(logSafeOtpType("magiclink")).toBe("magiclink");
    expect(logSafeOtpType("invite")).toBe("invite");
    expect(logSafeOtpType("email\n[auth/callback] 로그인 성공")).toBe("invalid");
    expect(logSafeOtpType("a".repeat(21))).toBe("invalid");
    expect(logSafeOtpType(null)).toBe("none");
  });
});
