import type { NextRequest } from "next/server";
import { refreshSession } from "@/adapters/supabase/proxySession";

export function proxy(request: NextRequest) {
  return refreshSession(request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|json|pdf|mjs|wasm)$).*)"],
};
