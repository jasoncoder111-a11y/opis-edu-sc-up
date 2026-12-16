import { describe, expect, it } from "vitest";
import { unitBasisNote, unitInfoRows } from "./unitInfo";

const asObject = (rows: ReturnType<typeof unitInfoRows>) => Object.fromEntries((rows ?? []).map((r) => [r.label, r.value]));

describe("이 호기 정보 (T3.19)", () => {
  it("운영 중 호기: 발전소·호기·노형(루프)·설비용량·운영허가일, 상태 줄 없음", () => {
    expect(unitInfoRows("한빛4호기")).toEqual([
      { label: "발전소", value: "한빛원자력본부 · 한빛 2발전소" },
      { label: "호기", value: "한빛4호기" },
      { label: "노형", value: "OPR1000 (한국표준형) · 2루프" },
      { label: "설비용량", value: "1,049 MWe" },
      { label: "운영허가일", value: "1995.06.02" },
    ]);
  });

  it("계속운전 대기 호기는 상태 줄을 붙인다", () => {
    expect(asObject(unitInfoRows("한빛2호기"))).toMatchObject({ 노형: "웨스팅하우스형 · 3루프", 상태: "계속운전 대기" });
  });

  it("가압중수로는 루프 없이 노형만", () => {
    expect(asObject(unitInfoRows("월성3호기")).노형).toBe("가압중수로 (CANDU)");
  });

  it("확인 전 값은 \"확인 중\"", () => {
    expect(asObject(unitInfoRows("새울1호기")).발전소).toBe("새울원자력본부 · 확인 중");
    expect(asObject(unitInfoRows("고리1호기"))).toMatchObject({ 운영허가일: "확인 중", 상태: "영구정지" });
  });

  it("영구정지 월성1호기 사건도 정보 카드·안내가 나온다 (상태 영구정지)", () => {
    expect(asObject(unitInfoRows("월성1호기"))).toMatchObject({ 호기: "월성1호기", 노형: "가압중수로 (CANDU)", 상태: "영구정지" });
    expect(unitBasisNote("월성1호기")).toContain("월성1호기");
  });

  it("여러 호기 공동 사건은 첫 호기 정보", () => {
    expect(asObject(unitInfoRows("한빛3，한빛4")).호기).toBe("한빛3호기");
  });

  it("옛 이름·띄어쓰기도 같은 호기, 기준표에 없는 호기는 null", () => {
    expect(asObject(unitInfoRows("신고리 4호기")).호기).toBe("새울2호기");
    expect(unitInfoRows("새울4호기")).toBeNull();
    expect(unitBasisNote("새울4호기")).toBeNull();
  });

  it("시뮬레이션 시작 안내 한 줄", () => {
    expect(unitBasisNote("한빛2호기")).toBe(
      "이 사건은 한빛2호기(웨스팅하우스형 · 3루프) 기준이에요. 내 호기와 설비·절차가 다를 수 있어요.",
    );
  });

  it("학습자 선택에 따라 뒷문장이 바뀐다 (T3.18)", () => {
    const head = "이 사건은 한빛3호기(OPR1000 (한국표준형) · 2루프) 기준이에요.";
    expect(unitBasisNote("한빛3호기", null)).toBe(`${head} 내 호기와 설비·절차가 다를 수 있어요.`);
    expect(unitBasisNote("한빛3호기", { kind: "reactor", key: "candu" })).toBe(`${head} 내 노형과 설비·절차가 다를 수 있어요.`);
    expect(unitBasisNote("한빛3호기", { kind: "reactor", key: "opr1000" })).toBe(
      `${head} 노형이 같아도 발전소·호기마다 설비가 다를 수 있어요.`,
    );
    expect(unitBasisNote("한빛3호기", { kind: "plant", key: "hanul-2" })).toBe(
      `${head} 노형이 같아도 발전소·호기마다 설비가 다를 수 있어요.`,
    );
    // 내 발전소 사건이면 기본 문구
    expect(unitBasisNote("한빛3호기", { kind: "plant", key: "hanbit-2" })).toBe(`${head} 내 호기와 설비·절차가 다를 수 있어요.`);
  });
});
