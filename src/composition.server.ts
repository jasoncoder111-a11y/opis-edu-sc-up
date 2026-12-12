/**
 * 서버 전용 조립 지점. 쿠키·세션을 쓰는 구현은 여기서만 고른다.
 * 공개 설정값이 없으면(로컬 모드) null이라 화면은 기존 안내를 보여준다.
 */
import { supabasePublicEnv } from "@/adapters/supabase/env";
import { supabaseAuthReader } from "@/adapters/supabase/auth";
import { supabaseFigureReader } from "@/adapters/supabase/figures";
import { supabaseFigureReview } from "@/adapters/supabase/figureReview";
import { supabaseInviteAdmin } from "@/adapters/supabase/invites";
import { supabaseProgressStore } from "@/adapters/supabase/progress";
import type { AuthReader } from "@/ports/auth";
import type { FigureReader } from "@/ports/figureRepo";
import type { FigureReviewAdmin } from "@/ports/figureReview";
import type { InviteAdmin } from "@/ports/invites";
import type { ProgressStore } from "@/ports/progressStore";

export const serverMode: "supabase" | "local" = supabasePublicEnv() ? "supabase" : "local";

export const authReader: AuthReader | null = serverMode === "supabase" ? supabaseAuthReader : null;
export const figureReader: FigureReader | null = serverMode === "supabase" ? supabaseFigureReader : null;
export const progressStore: ProgressStore | null = serverMode === "supabase" ? supabaseProgressStore : null;
export const inviteAdmin: InviteAdmin | null = serverMode === "supabase" ? supabaseInviteAdmin : null;
export const figureReview: FigureReviewAdmin | null = serverMode === "supabase" ? supabaseFigureReview : null;
