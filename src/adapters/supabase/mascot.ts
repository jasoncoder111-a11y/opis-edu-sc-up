import type { MascotId } from "@/domain/mascot";
import { createSupabaseServer } from "./server";

const BUCKET = "mascot";

/**
 * 웅찌 이미지 읽기 (비공개 버킷 `mascot`, 마이그레이션 022). 사용자 자신의 세션으로 내려받는다(서비스 롤 키 없음).
 * Storage 정책이 로그인 사용자(authenticated)에게만 읽기를 허용한다. 로그인 안 했거나 파일이 없으면 null.
 */
export async function readMascotImage(id: MascotId): Promise<ArrayBuffer | null> {
  const supabase = await createSupabaseServer();
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) return null;
  const { data, error } = await supabase.storage.from(BUCKET).download(`${id}.webp`);
  if (error || !data) return null;
  return data.arrayBuffer();
}
