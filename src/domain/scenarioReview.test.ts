import { describe, expect, it } from "vitest";
import {
  QA_BADGE_LABEL,
  qaBadge,
  belowCount,
  checkReviewNote,
  latestRuns,
  openRejections,
  parseReviewAction,
  parseScenarioListStatus,
  parseSeenRev,
  reviewActionLabel,
  reviewActions,
  scenarioDetailHref,
  scenarioReviewHref,
  scoreCells,
  toScores,
  toStringList,
} from "./scenarioReview";
import { isHumanReviewed } from "./scenario";

const RUBRIC = {
  citation: { label: "근거 인용: 설명", min: 5 },
  style: { label: "문체: 설명", min: 4 },
};

describe("검수 동작", () => {
  it("게시본은 내리기만, 그 밖은 게시·반려 (DB review_scenario와 같은 규칙)", () => {
    expect(reviewActions("published")).toEqual(["unpublish"]);
    expect(reviewActions("review")).toEqual(["publish", "send_back"]);
    expect(reviewActions("draft")).toEqual(["publish", "send_back"]);
  });

  it("2인 승인: 내가 승인했으면 승인 버튼이 없고, 문구는 첫 승인·두 번째 승인이 다르다", () => {
    const none = { rev: 3, firstApproved: false, mine: false };
    const other = { rev: 3, firstApproved: true, mine: false };
    const mine = { rev: 3, firstApproved: true, mine: true };
    expect(reviewActions("review", none)).toEqual(["publish", "send_back"]);
    expect(reviewActions("review", other)).toEqual(["publish", "send_back"]);
    expect(reviewActions("review", mine)).toEqual(["send_back"]);
    expect(reviewActions("published", none)).toEqual(["unpublish"]);
    expect(reviewActionLabel("publish", none)).toBe("승인");
    expect(reviewActionLabel("publish", other)).toBe("승인하고 게시");
    // 마이그레이션 026 전 DB: 승인 1번에 게시되므로 전과 같은 문구
    expect(reviewActionLabel("publish", null)).toBe("게시");
    expect(reviewActionLabel("send_back", other)).toBe("반려");
  });

  it("내용 번호는 0 이상의 정수만 받는다", () => {
    expect(parseSeenRev("0")).toBe(0);
    expect(parseSeenRev("12")).toBe(12);
    for (const bad of [null, "", "-1", "1.5", "a", "99999999999"]) expect(parseSeenRev(bad)).toBeNull();
  });

  it("반려 사유: 시나리오별 가장 최근 것, 그 뒤 게시됐으면 해결된 것", () => {
    const row = (targetId: string, decision: string, comment: string | null, createdAt: string) => ({ targetId, decision, comment, createdAt });
    const m = openRejections([
      row("a", "request_changes", "옛 사유", "2026-12-01"),
      row("a", "request_changes", " 새 사유 ", "2026-12-03"),
      row("a", "first_approve", null, "2026-12-04"),
      row("b", "request_changes", "해결된 사유", "2026-12-01"),
      row("b", "approve", null, "2026-12-02"),
    ]);
    expect([...m]).toEqual([["a", { comment: "새 사유", createdAt: "2026-12-03" }]]);
  });

  it("알 수 없는 동작은 버린다", () => {
    expect(parseReviewAction("publish")).toBe("publish");
    expect(parseReviewAction("delete")).toBeNull();
    expect(parseReviewAction(null)).toBeNull();
  });

  it("반려는 사유가 꼭 있어야 하고, 메모는 다듬어 길이를 제한한다", () => {
    expect(checkReviewNote("send_back", "  ")).toMatchObject({ ok: false });
    expect(checkReviewNote("send_back", " 11쪽 확인 ")).toEqual({ ok: true, note: "11쪽 확인" });
    expect(checkReviewNote("publish", "")).toEqual({ ok: true, note: null });
    expect(checkReviewNote("publish", "가".repeat(2001))).toMatchObject({ ok: false });
  });
});

describe("목록 필터", () => {
  it("기본은 검수 대기, 잘못된 값도 검수 대기", () => {
    expect(parseScenarioListStatus({})).toBe("review");
    expect(parseScenarioListStatus({ status: "published" })).toBe("published");
    expect(parseScenarioListStatus({ status: ["draft", "x"] })).toBe("draft");
    expect(parseScenarioListStatus({ status: "archived" })).toBe("review");
  });

  it("주소는 기본값을 생략한다", () => {
    expect(scenarioReviewHref("review")).toBe("/admin/scenarios");
    expect(scenarioReviewHref("draft")).toBe("/admin/scenarios?status=draft");
    expect(scenarioDetailHref("abc")).toBe("/admin/scenarios?id=abc");
  });
});

describe("AI 검수 배지", () => {
  const authored = { generatorProfile: "authored", evaluatorModel: null };
  it("Claude 직접 작성 + 평가 모델 없음은 'AI 검수 통과'가 아니다", () => {
    expect(qaBadge("passed", authored)).toBe("authored");
    expect(QA_BADGE_LABEL[qaBadge("passed", authored)]).toBe("Claude 작성 · 규칙 통과");
  });
  it("평가 모델 채점이 있거나 생성 경로가 다르면 qa_status 그대로", () => {
    expect(qaBadge("passed", { generatorProfile: "authored", evaluatorModel: "eval-model" })).toBe("passed");
    expect(qaBadge("needs_attention", authored)).toBe("needs_attention");
    expect(qaBadge("passed", { generatorProfile: "free", evaluatorModel: "eval-model" })).toBe("passed");
    expect(qaBadge("passed", null)).toBe("passed");
    expect(QA_BADGE_LABEL.passed).toBe("AI 검수 통과");
  });
});

describe("검수 기록 요약", () => {
  it("대상별 마지막 회차", () => {
    const m = latestRuns([
      { targetId: "a", iteration: 1 },
      { targetId: "a", iteration: 3 },
      { targetId: "b", iteration: 2 },
      { targetId: "a", iteration: 2 },
    ]);
    expect(m.get("a")?.iteration).toBe(3);
    expect(m.get("b")?.iteration).toBe(2);
  });

  it("통과선 대비 점수, 빠진 점수는 미달", () => {
    const cells = scoreCells({ citation: 4 }, RUBRIC);
    expect(cells).toEqual([
      { key: "citation", label: "근거 인용", score: 4, min: 5, ok: false },
      { key: "style", label: "문체", score: null, min: 4, ok: false },
    ]);
    expect(belowCount(cells)).toBe(2);
    expect(belowCount(scoreCells({ citation: 5, style: 4 }, RUBRIC))).toBe(0);
  });

  it("jsonb 값 정리", () => {
    expect(toStringList(["a", 1, "b"])).toEqual(["a", "b"]);
    expect(toStringList(null)).toEqual([]);
    expect(toScores({ citation: 3, x: "y" })).toEqual({ citation: 3 });
    expect(toScores([1])).toBeNull();
  });
});

describe("사람 검수 표시", () => {
  it("게시 + 사람 게시 시각이 있어야 검수 콘텐츠 (AI 미달이어도)", () => {
    expect(isHumanReviewed({ isSample: false, status: "published", reviewedAt: "2026-12-12T00:00:00Z" })).toBe(true);
    expect(isHumanReviewed({ isSample: false, status: "published", reviewedAt: null })).toBe(false);
    expect(isHumanReviewed({ isSample: true, status: "published", reviewedAt: "2026-12-12T00:00:00Z" })).toBe(false);
    expect(isHumanReviewed({ isSample: false, status: "review", reviewedAt: "2026-12-12T00:00:00Z" })).toBe(false);
  });
});
