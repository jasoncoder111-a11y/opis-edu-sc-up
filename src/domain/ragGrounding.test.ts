import { describe, expect, it } from "vitest";
import { checkAnswer, numberSources, ragEventLabel, type RagSource } from "./rag";
import {
  checkSentenceGrounding,
  citedSourceText,
  GROUNDING_MIN_COVERAGE,
  groundCheck,
  groundingProblems,
  normalizeForGrounding,
} from "./ragGrounding";

/** 테스트용으로 지어 쓴 보고서풍 근거 (실제 보고서 문장 아님) */
const wolsong = { eventId: "e-1", eventFolder: "2025-09-19_월성2호기", eventLabel: ragEventLabel("2025-09-19", "월성2호기") };
const kori = { eventId: "e-2", eventFolder: "2024-01-01_고리2호기", eventLabel: ragEventLabel("2024-01-01", "고리2호기") };

const C1 =
  "2025년 9월 19일 14:32경 감속재 순환펌프 1대가 정지하여 감속재 계통 유량이 감소하였다. 운전원은 경보를 확인한 후 " +
  "비정상운전절차서에 따라 예비 펌프를 기동하였고, 약 10분 후 유량이 정상으로 회복되었다.";
const C2 = "정지 원인은 펌프 전동기 차단기의 과전류 계전기 오동작으로 확인되었다. 계전기 설정값은 1,250 A였다.";
const C3 = "원자로 출력은 100%를 유지하였으며 냉각재 압력은 9.9 MPa로 정상 범위였다. INES 0등급으로 평가하였다.";
const C4 = "충전펌프 2대 중 1대를 수동으로 정지하였다. 체적제어탱크 수위는 45%였다.";

const sources: RagSource[] = numberSources([
  { ...wolsong, documentKind: "investigation", page: 7, section: "2.2 사건 전개과정", content: C1 },
  { ...wolsong, documentKind: "investigation", page: 9, section: "3.1 직접 원인", content: C2 },
  { ...wolsong, documentKind: "grade", page: 3, content: C3 },
  { ...kori, documentKind: "investigation", page: 7, content: C4 },
]);

/** 모델 답 → 인용 검증 + 근거 대조 */
const judge = (text: string) => groundCheck(checkAnswer(text, sources), sources);
const g = (sentence: string, src: string) => checkSentenceGrounding(sentence, src);

describe("근거 대조: 바르게 바꿔 말한 문장은 통과", () => {
  it.each([
    ["어미·조사만 바뀜", "감속재 순환펌프 1대가 정지해 감속재 계통 유량이 감소했습니다.", C1],
    ["어순·연결어미 바뀜", "운전원은 경보를 확인하고 비정상운전절차서에 따라 예비 펌프를 기동했습니다.", C1],
    ["수치·단위 그대로", "약 10분 후 유량이 정상으로 회복되었습니다.", C1],
    ["시각을 한글로", "펌프는 14시 32분경에 정지했습니다.", C1],
    ["날짜를 한글로", "2025년 9월 19일 감속재 순환펌프가 정지했습니다.", C1],
    ["사건 표시를 밝힘", "2025.09.19 월성2호기 사건에서는 감속재 순환펌프가 정지했습니다.", citedSourceText(sources, [1])],
    ["원인 설명", "정지 원인은 차단기의 과전류 계전기 오동작이었습니다.", C2],
    ["천 단위 쉼표 없이", "계전기 설정값은 1250 A였습니다.", C2],
    ["영문 약어", "이 사건은 INES 0등급으로 평가되었습니다.", C3],
    ["퍼센트·압력", "원자로 출력은 100%를 유지했고 냉각재 압력은 9.9 MPa였습니다.", C3],
    ["퍼센트를 한글로", "원자로 출력은 100퍼센트를 유지했습니다.", C3],
    ["띄어쓰기 다름", "감속재순환펌프가 정지하였습니다.", C1],
    ["일부 낱말을 비슷한 말로", "운전원이 신속하게 예비 펌프를 가동하여 유량을 회복시켰습니다.", C1],
    ["질문 틀 낱말", "따라서 이번 사건의 직접 원인은 계전기 오동작으로 확인되었습니다.", C2],
  ])("%s", (_name, sentence, src) => {
    const r = g(sentence, src);
    expect(r, JSON.stringify(r)).toMatchObject({ ok: true });
  });
});

describe("근거 대조: 지어낸 수치·사실은 실패", () => {
  it.each([
    ["없는 수치", "약 15분 후 유량이 회복되었습니다.", C1, "missingNumbers"],
    ["다른 시각", "펌프는 15시 10분경 정지했습니다.", C1, "missingNumbers"],
    ["다른 날짜", "2025년 9월 20일 감속재 순환펌프가 정지했습니다.", C1, "missingNumbers"],
    ["소수점을 바꿈", "냉각재 압력은 9.5 MPa였습니다.", C3, "missingNumbers"],
    ["숫자는 있되 단위가 다름", "냉각재 압력은 9.9 kPa였습니다.", C3, "missingUnits"],
    ["숫자는 있되 다른 대상의 단위", "펌프 10대가 정지했습니다.", C1, "missingUnits"],
    ["소수의 한 조각만 따옴", "출력은 9%로 떨어졌습니다.", C3, "missingNumbers"],
    ["없는 영문 약어", "이 사건은 LOCA로 이어졌습니다.", C3, "missingTerms"],
    ["없는 등급", "INES 1등급으로 평가되었습니다.", C3, "missingNumbers"],
  ])("%s", (_name, sentence, src, field) => {
    const r = g(sentence, src);
    expect(r.ok).toBe(false);
    expect((r as unknown as Record<string, string[]>)[field].length).toBeGreaterThan(0);
  });
  it.each([
    ["원인을 지어냄", "정지 원인은 밸브 누설과 배관 균열이었습니다.", C2],
    ["사건을 지어냄", "감속재 누설로 화재가 일어나 소방대가 출동했습니다.", C1],
    ["전혀 다른 내용", "운전원 교육 부족과 관리자 감독 소홀이 겹쳤습니다.", C1],
    ["다른 사건의 근거로 답함", "충전펌프를 수동으로 정지했습니다.", C1],
  ])("근거에 없는 내용: %s", (_name, sentence, src) => {
    const r = g(sentence, src);
    expect(r.ok).toBe(false);
    expect(r.coverage).toBeLessThan(GROUNDING_MIN_COVERAGE);
    expect(r.unsupportedWords.length).toBeGreaterThan(0);
  });
});

describe("근거 대조: 세부 규칙", () => {
  it("비교용 글은 단위·날짜 표기를 통일한다", () => {
    expect(normalizeForGrounding("10 °C, 5퍼센트, 2025-09-19")).toBe("10 ℃, 5%, 2025.09.19");
    expect(normalizeForGrounding("Ｉ ＮＥＳ")).toBe("i nes");
  });
  it("℃는 °C·도C 표기와 같다", () => {
    expect(g("온도는 35℃였습니다.", "온도는 35 °C로 측정되었다.").ok).toBe(true);
    expect(g("온도는 36℃였습니다.", "온도는 35 °C로 측정되었다.").ok).toBe(false);
  });
  it("인용 표시 숫자는 수치로 세지 않는다", () => {
    expect(g("예비 펌프를 기동했습니다 [3].", C1).ok).toBe(true);
  });
  it("어느 문장에나 오는 말만 있으면 통과 (센 어절 없음)", () => {
    const r = g("그리고 이후 확인되었습니다.", C1);
    expect(r).toMatchObject({ ok: true, coverage: 1 });
  });
  it("근거의 낱말 일부만 같고 나머지가 지어낸 것이면 실패", () => {
    // 펌프·정지·수위만 근거에 있다 → 3/8
    const r = g("펌프 정지로 증기발생기 수위 급감과 원자로 자동정지가 일어났습니다.", C4);
    expect(r.ok).toBe(false);
  });
  it("인용한 근거 여러 개를 합쳐 대조한다", () => {
    const text = citedSourceText(sources, [1, 3]);
    expect(g("감속재 순환펌프가 정지했지만 원자로 출력은 100%를 유지했습니다.", text).ok).toBe(true);
    expect(g("감속재 순환펌프가 정지했지만 원자로 출력은 100%를 유지했습니다.", C1).ok).toBe(false);
  });
  it("근거의 사건 표시·절 제목도 근거 글이다", () => {
    const text = citedSourceText(sources, [2]);
    expect(text).toContain("2025.09.19 · 월성2호기");
    expect(text).toContain("3.1 직접 원인");
  });
});

describe("답변 전체 대조 (checkAnswer 뒤)", () => {
  it("바르게 인용한 답은 그대로 통과한다", () => {
    const r = judge(
      "감속재 순환펌프 1대가 정지해 유량이 감소했습니다 [1]. 정지 원인은 과전류 계전기 오동작이었습니다 [2]. " +
        "이 사건은 INES 0등급으로 평가되었습니다 [3].",
    );
    expect(r.ok).toBe(true);
    expect(r.ok && r.answer.sentences).toHaveLength(3);
  });
  it("번호는 맞아도 다른 근거를 인용하면 실패한다 (원인 문장에 [1])", () => {
    const r = judge("정지 원인은 과전류 계전기 오동작이었습니다 [1].");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problems[0]).toContain("인용한 근거 [1]에 없는 내용");
  });
  it("수치를 지어내면 문제에 그 수치를 적는다", () => {
    const r = judge("약 30분 후 유량이 정상으로 회복되었습니다 [1].");
    expect(!r.ok && r.problems).toEqual([expect.stringContaining("없는 수치(30)")]);
  });
  it("단위를 바꾸면 문제에 적는다", () => {
    const r = judge("냉각재 압력은 9.9 kPa였습니다 [3].");
    expect(!r.ok && r.problems).toEqual([expect.stringContaining("수치·단위가 다릅니다(9.9 kpa)")]);
  });
  it("영문 용어를 지어내면 문제에 적는다", () => {
    const r = judge("이 사건은 LOCA로 평가되었습니다 [3].");
    expect(!r.ok && r.problems.join()).toContain("없는 용어(loca)");
  });
  it("인용 검증 실패는 그대로 둔다 (대조하지 않는다)", () => {
    const r = judge("원인은 밸브 누설입니다 [9].");
    expect(!r.ok && r.problems[0]).toContain("근거에 없는 번호 [9]");
  });
  it("확인되지 않음 답과 인용 없는 '확인되지 않음' 문장은 대조하지 않는다", () => {
    expect(judge("보고서에서 확인되지 않음").ok).toBe(true);
    const partial = judge("예비 펌프를 기동했습니다 [1]. 정확한 정비 이력은 보고서에서 확인되지 않습니다.");
    expect(partial.ok).toBe(true);
  });
  it("문장마다 따로 본다: 한 문장만 어긋나도 실패", () => {
    const r = judge("예비 펌프를 기동했습니다 [1]. 이후 원자로가 자동으로 정지했습니다 [1].");
    expect(r.ok).toBe(false);
    expect(!r.ok && r.problems).toHaveLength(1);
  });
  it("groundingProblems: notFound 답은 비어 있다", () => {
    expect(groundingProblems({ notFound: true, sentences: [{ text: "x", citations: [] }] }, sources)).toEqual([]);
  });
});
