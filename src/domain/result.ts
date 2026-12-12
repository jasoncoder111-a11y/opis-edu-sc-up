/** 실패를 throw 대신 값으로 돌려주는 공통 계약 (TRD 14.2 LSP). */
export type ErrorCode = "rate_limit" | "timeout" | "bad_output" | "unavailable";

export type Result<T> =
  | { ok: true; value: T }
  | { ok: false; code: ErrorCode; message: string };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = <T = never>(code: ErrorCode, message: string): Result<T> => ({
  ok: false,
  code,
  message,
});
