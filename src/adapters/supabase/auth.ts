import type { AuthReader } from "@/ports/auth";
import { createSupabaseServer } from "./server";

export const supabaseAuthReader: AuthReader = {
  async currentUser() {
    const supabase = await createSupabaseServer();
    if (!supabase) return null;
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (!claims?.sub) return null;
    return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
  },
};
