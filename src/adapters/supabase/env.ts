/** 공개 설정값 2개. 둘 다 있을 때만 Supabase 모드, 없으면 로컬 모드로 둔다 (CI·E2E 포함). */
export interface SupabasePublicEnv {
  url: string;
  key: string;
}

export function supabasePublicEnv(): SupabasePublicEnv | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}
