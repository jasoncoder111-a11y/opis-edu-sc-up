import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/adapters/supabase/server";
import { safeNextPath } from "@/domain/safeRedirect";

/** 메일 링크 도착 지점. 매직링크(code)와 초대·확인 링크(token_hash) 둘 다 받는다. */
export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const store = await cookies();
  const next = safeNextPath(url.searchParams.get("next") ?? store.get("opis_login_next")?.value);
  store.delete("opis_login_next");
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;

  const supabase = await createSupabaseServer();
  if (supabase) {
    const { error } = code
      ? await supabase.auth.exchangeCodeForSession(code)
      : tokenHash && type
        ? await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
        : { error: new Error("missing") };
    if (!error) return NextResponse.redirect(new URL(next, url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=link", url.origin));
}
