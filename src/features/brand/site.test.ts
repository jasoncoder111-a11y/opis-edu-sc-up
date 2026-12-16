import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import { rootSocialMetadata, SITE_SUBTITLE, siteUrl, socialMetadata, TITLE_TEMPLATE } from "./site";

describe("siteUrl", () => {
  it("NEXT_PUBLIC_SITE_URL을 먼저 쓴다", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "https://edu.example.kr", VERCEL_URL: "x.vercel.app" }).href).toBe(
      "https://edu.example.kr/",
    );
  });
  it("없으면 Vercel 운영 주소 → 배포 주소 순", () => {
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "opis.vercel.app", VERCEL_URL: "p.vercel.app" }).host).toBe(
      "opis.vercel.app",
    );
    expect(siteUrl({ VERCEL_URL: "p.vercel.app" }).href).toBe("https://p.vercel.app/");
  });
  it("잘못된 값이나 아무것도 없으면 로컬 주소", () => {
    expect(siteUrl({ NEXT_PUBLIC_SITE_URL: "not a url" }).href).toBe("http://localhost:3000/");
    expect(siteUrl({ PORT: "3100" }).href).toBe("http://localhost:3100/");
  });
});

describe("socialMetadata", () => {
  it("공유 제목·설명을 openGraph·twitter에 같이 넣고 사이트 공통 필드를 유지한다", () => {
    const m = socialMetadata("사건", "설명");
    // 탭 제목은 레이아웃 템플릿("%s · 나라면")이 이름을 붙이므로 앞부분만, 공유 제목은 이름까지
    expect(m.title).toBe("사건");
    expect(TITLE_TEMPLATE).toBe("%s · 나라면");
    expect(m.openGraph).toMatchObject({ title: "사건 · 나라면", description: "설명", siteName: "나라면", locale: "ko_KR" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "사건 · 나라면" });
  });
  it("덮어쓴 openGraph에도 사이트 기본 그림을 넣고, 자기 그림이 있는 화면은 비워 둔다", () => {
    expect(JSON.stringify(socialMetadata("사건", "설명").openGraph)).toContain("/opengraph-image");
    expect(JSON.stringify(socialMetadata("사건", "설명").twitter)).toContain("/twitter-image");
    const own = socialMetadata("사건", "설명", { ownImage: true });
    expect(JSON.stringify(own.openGraph)).not.toContain("images");
    expect(JSON.stringify(own.twitter)).not.toContain("images");
  });
});

describe("보이는 이름 (12-16 결정)", () => {
  it("부제와 사이트 기본 공유 문구에 부제·비공식 표기를 넣는다", () => {
    expect(SITE_SUBTITLE).toBe("그 순간, 나라면 어떻게 했을까");
    expect(rootSocialMetadata.openGraph).toMatchObject({ siteName: "나라면" });
    expect(String(rootSocialMetadata.openGraph?.description)).toMatch(/^그 순간, 나라면 어떻게 했을까\..*비공식 교육용$/);
  });
});

describe("manifest", () => {
  const m = manifest();
  it("이름·시작 주소·표시 방식", () => {
    expect(m).toMatchObject({ short_name: "나라면", start_url: "/", display: "standalone", lang: "ko" });
    expect(m.name).toBe("나라면 — 그 순간, 나라면 어떻게 했을까");
  });
  it("192·512 아이콘과 마스커블 512를 갖는다", () => {
    const icons = m.icons ?? [];
    expect(icons.some((i) => i.sizes === "192x192" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "any")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
  });
});
