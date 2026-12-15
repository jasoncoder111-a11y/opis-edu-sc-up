/**
 * 웅찌 이미지 (T10.3, 04_TRD). 정해진 40개 이름만, 로그인 사용자 세션으로 비공개 버킷 `mascot`에서 읽어 내준다.
 * 이름이 목록 밖·로그인 안 함·로컬 모드·파일 없음 → 본문 없는 404 (화면은 이미지 없이 문구만 남는다).
 */
import { mascotImage } from "@/composition.server";
import { isMascotId } from "@/domain/mascot";

const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: Request, ctx: RouteContext<"/api/mascot/[name]">) {
  const { name } = await ctx.params;
  if (!isMascotId(name) || !mascotImage) return notFound();
  const body = await mascotImage(name).catch(() => null);
  if (!body) return notFound();
  return new Response(body, {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
