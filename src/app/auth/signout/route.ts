import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServer } from "@/adapters/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createSupabaseServer();
  await supabase?.auth.signOut();
  return NextResponse.redirect(new URL("/login", request.nextUrl.origin), { status: 303 });
}
