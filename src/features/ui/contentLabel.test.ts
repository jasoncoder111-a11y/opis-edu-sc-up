import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContentLabel } from "./index";

const html = (props: Parameters<typeof ContentLabel>[0]) => renderToStaticMarkup(createElement(ContentLabel, props));

describe("ContentLabel", () => {
  it("게시한 시나리오를 사람이 검수했다고 표시하지 않는다", () => {
    expect(html({ reviewed: true })).toContain("AI 교차 검수 · 전문가 미검수");
    expect(html({ reviewed: true })).not.toContain("사람 검수");
  });
  it("예시는 예시 · 미검수, 게시한 구조화는 사람 검수 그대로", () => {
    expect(html({ reviewed: false })).toContain("예시 · 미검수");
    expect(html({ reviewed: true, kind: "structure" })).toContain("사람 검수");
  });
});
