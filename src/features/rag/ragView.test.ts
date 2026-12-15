import { describe, expect, it } from "vitest";
import { sourceChip, toRagView, RAG_FALLBACK_MESSAGE, type RagEventFiles } from "./ragView";

const VIEWING = "2025-09-19_월성2호기";
const OTHER = "2025-01-12_월성2호기";
const events: RagEventFiles[] = [
  { id: VIEWING, eventDate: "2025-09-19", files: [`${VIEWING}_등급평가.pdf`, `${VIEWING}_조사보고서.pdf`] },
  { id: OTHER, eventDate: "2025-01-12", files: [`${OTHER}_조사보고서.pdf`] },
];
const cite = (eventFolder: string, eventLabel: string, documentKind: "investigation" | "grade", page: number, n = 1) => ({
  n,
  eventId: `db-${eventFolder}`,
  eventFolder,
  eventLabel,
  documentKind,
  page,
});

describe("sourceChip", () => {
  it("보고 있는 사건이면 문서·쪽만, 그 사건 원문의 해당 쪽을 연다", () => {
    const chip = sourceChip(cite(VIEWING, "2025.09.19 · 월성2호기", "investigation", 7), VIEWING, events);
    expect(chip.text).toBe("조사보고서 7쪽");
    expect(chip.href).toContain(encodeURIComponent(VIEWING));
    expect(chip.href).toContain(encodeURIComponent(`${VIEWING}_조사보고서.pdf`));
    expect(chip.href).toMatch(/#page=7$/);
  });

  it("다른 사건이면 사건 이름을 붙이고 그 사건(칩의 eventFolder)의 원문을 연다", () => {
    const chip = sourceChip(cite(OTHER, "2025.01.12 · 월성2호기", "investigation", 3), VIEWING, events);
    expect(chip.text).toBe("2025.01.12 · 월성2호기 · 조사보고서 3쪽");
    expect(chip.href).toContain(`/2025/${encodeURIComponent(OTHER)}/`);
    expect(chip.href).not.toContain(encodeURIComponent(VIEWING));
  });

  it("사건 없이 물었으면 모든 칩에 사건 이름을 붙인다", () => {
    expect(sourceChip(cite(VIEWING, "2025.09.19 · 월성2호기", "grade", 2), null, events).text).toBe(
      "2025.09.19 · 월성2호기 · 등급평가 2쪽",
    );
  });

  it("사건이나 문서 파일을 찾지 못하면 링크 없이 글만", () => {
    expect(sourceChip(cite("2099-01-01_없음", "2099.01.01 · 없음", "investigation", 1), VIEWING, events).href).toBeNull();
    expect(sourceChip(cite(OTHER, "2025.01.12 · 월성2호기", "grade", 1), VIEWING, events).href).toBeNull();
  });
});

describe("toRagView", () => {
  const answer = {
    ok: true,
    sentences: [
      {
        text: "작업 중 냉각재가 새어 나왔습니다.",
        citations: [
          cite(VIEWING, "2025.09.19 · 월성2호기", "investigation", 7, 1),
          cite(VIEWING, "2025.09.19 · 월성2호기", "investigation", 7, 2),
        ],
      },
      { text: "비슷한 일이 다른 사건에도 있었습니다.", citations: [cite(OTHER, "2025.01.12 · 월성2호기", "investigation", 3)] },
    ],
    notFound: false,
    sources: [],
    keywordOnly: true,
    model: "m",
    cached: false,
    remaining: 17,
  };

  it("답변: 문장마다 칩(같은 쪽은 하나로), 키워드만·남은 횟수", () => {
    const v = toRagView(200, answer, VIEWING, events);
    expect(v.kind).toBe("answer");
    if (v.kind !== "answer") return;
    expect(v.sentences[0].chips.map((c) => c.text)).toEqual(["조사보고서 7쪽"]);
    expect(v.sentences[1].chips.map((c) => c.text)).toEqual(["2025.01.12 · 월성2호기 · 조사보고서 3쪽"]);
    expect(v.keywordOnly).toBe(true);
    expect(v.notFound).toBe(false);
    expect(v.remaining).toBe(17);
  });

  it("확인되지 않음", () => {
    const v = toRagView(200, { ...answer, sentences: [{ text: "보고서에서 확인되지 않습니다.", citations: [] }], notFound: true, remaining: null }, VIEWING, events);
    expect(v).toMatchObject({ kind: "answer", notFound: true, remaining: null });
  });

  it("401은 로그인 안내, 429는 한도, 503은 서버 문구 그대로", () => {
    expect(toRagView(401, { ok: false, error: "unauthorized", message: "로그인하면 …" }, VIEWING, events)).toEqual({
      kind: "login",
      message: "로그인하면 …",
    });
    expect(toRagView(429, { ok: false, error: "daily_limit", message: "오늘 …", remaining: 0 }, VIEWING, events)).toEqual({
      kind: "limit",
      message: "오늘 …",
      remaining: 0,
    });
    expect(toRagView(503, { ok: false, error: "unavailable", message: "잠시 후", remaining: 5 }, VIEWING, events)).toEqual({
      kind: "error",
      message: "잠시 후",
      remaining: 5,
    });
  });

  it("본문이 깨졌으면 장애 안내로", () => {
    expect(toRagView(500, null, VIEWING, events)).toEqual({ kind: "error", message: RAG_FALLBACK_MESSAGE, remaining: null });
    expect(toRagView(200, { ok: true }, VIEWING, events).kind).toBe("error");
  });
});
