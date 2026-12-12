/** 로그인 상태 읽기 포트. */
export interface SessionUser {
  id: string;
  email: string | null;
}

export interface AuthReader {
  currentUser(): Promise<SessionUser | null>;
}
