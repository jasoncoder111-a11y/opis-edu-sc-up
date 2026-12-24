import { describe, expect, it } from "vitest";
import { MASCOT_IDS, MASCOT_PX, isMascotId, mascotFor, type MascotSituation } from "./mascot";

describe("웅찌 이미지 id", () => {
  it("자세 20 + 표정 10 + 테마 10 = 40개, 중복 없음", () => {
    expect(MASCOT_IDS).toHaveLength(40);
    expect(new Set(MASCOT_IDS).size).toBe(40);
  });
  it("정해진 목록만 통과한다 (경로 조작·확장자·범위 밖 거부)", () => {
    for (const ok of ["po_01", "po_20", "fe_10", "ds_05"]) expect(isMascotId(ok)).toBe(true);
    for (const bad of ["po_00", "po_21", "fe_11", "ds_11", "po_01.webp", "../po_01", "PO_01", "", null, 1]) {
      expect(isMascotId(bad)).toBe(false);
    }
  });
  it("크기: S 32 · M 48 · L 80 px (작은 포인트, 원본보다 작게)", () => {
    expect(MASCOT_PX).toEqual({ S: 32, M: 48, L: 80 });
  });
});

describe("배치 규칙 (10_캐릭터_웅찌_적용계획 4절)", () => {
  it("홈 인사: 낮에는 손흔들며 인사, 밤 교대에는 앉아있기", () => {
    expect(mascotFor({ screen: "home", hour: 9 })).toEqual({ pose: "po_01", size: "S" });
    expect(mascotFor({ screen: "home", hour: 23 })?.pose).toBe("po_03");
    expect(mascotFor({ screen: "home", hour: 3 })?.pose).toBe("po_03");
    expect(mascotFor({ screen: "home", hour: 6 })?.pose).toBe("po_01");
    // 처음 5단계 완료 안내(09 G3): 인사 대신 에너지 폭발 M 하나
    expect(mascotFor({ screen: "home", hour: 9, guideComplete: true })).toEqual({ pose: "po_13", size: "M" });
  });
  it("빈 상태에만 나오는 화면", () => {
    expect(mascotFor({ screen: "library", resultCount: 0 })?.pose).toBe("po_08");
    expect(mascotFor({ screen: "library", resultCount: 3 })).toBeNull();
    expect(mascotFor({ screen: "collection", owned: 0 })).toEqual({ pose: "po_16", size: "L" });
    expect(mascotFor({ screen: "collection", owned: 1 })).toBeNull();
  });
  it("노트가 있으면 경청하는 자세, 없으면 엄지 척 (틀린 것을 탓하는 표정 없음)", () => {
    expect(mascotFor({ screen: "me", notes: 2 })?.pose).toBe("po_18");
    expect(mascotFor({ screen: "me", notes: 0 })?.pose).toBe("po_14");
  });
  it("시나리오 완료: 점프하기, 희귀 카드는 감동", () => {
    expect(mascotFor({ screen: "sim", phase: "done" })).toEqual({ pose: "po_04", size: "L" });
    expect(mascotFor({ screen: "sim", phase: "done", rare: true })?.pose).toBe("fe_08");
  });
  it("팀 목표: 진행 허그, 달성 하트, 불러오기 실패 앉아있기", () => {
    expect(mascotFor({ screen: "team", state: "ready" })?.pose).toBe("po_11");
    expect(mascotFor({ screen: "team", state: "ready", reached: true })?.pose).toBe("po_17");
    expect(mascotFor({ screen: "team", state: "error" })?.pose).toBe("po_03");
    expect(mascotFor({ screen: "team", state: "signedOut" })).toBeNull();
  });
  it("직무 선택은 참여를 유도하는 자세, 체험 시나리오 시작 전(첫 실행)은 고개숙여 인사", () => {
    expect(mascotFor({ screen: "onboarding" })).toEqual({ pose: "po_20", size: "M" });
    expect(mascotFor({ screen: "onboarding", step: "trial" })).toEqual({ pose: "po_15", size: "M" });
  });
  it("AI 조사관 하루 한도 안내에는 에너지 충전 테마", () => {
    expect(mascotFor({ screen: "rag", view: "limit" })).toEqual({ pose: "ds_05", size: "M" });
  });
});

describe("넣지 않는 곳 (4.5)", () => {
  it("시뮬레이션 시작 전·장면 진행 중·결과 시트(오답 포함)에는 항상 없다", () => {
    for (const phase of ["intro", "scene", "feedback"] as const) {
      expect(mascotFor({ screen: "sim", phase })).toBeNull();
      expect(mascotFor({ screen: "sim", phase, rare: true })).toBeNull();
    }
  });
  it("3분 도전 카드 풀이·해설에는 없다", () => {
    expect(mascotFor({ screen: "daily", phase: "card" })).toBeNull();
    expect(mascotFor({ screen: "daily", phase: "result" })).toBeNull();
    expect(mascotFor({ screen: "daily", phase: "empty" })).toBeNull();
    expect(mascotFor({ screen: "daily", phase: "done" })?.pose).toBe("po_14");
  });
  it("AI 답변·로그인 안내·오류에는 없다", () => {
    for (const view of ["idle", "answer", "login", "error"] as const) expect(mascotFor({ screen: "rag", view })).toBeNull();
  });
  it("서버 오류 화면(잠시 후 다시)에는 앉아있기 M", () => {
    expect(mascotFor({ screen: "serverError" })).toEqual({ pose: "po_03", size: "M" });
  });
  it("관리자 화면에는 없다", () => {
    expect(mascotFor({ screen: "admin" })).toBeNull();
  });
  it("화남·눈물·삐짐(fe_02·fe_04·po_19)은 어느 화면에도 쓰지 않는다", () => {
    const all: MascotSituation[] = [
      ...Array.from({ length: 24 }, (_, hour) => ({ screen: "home", hour }) as const),
      { screen: "onboarding" },
      { screen: "onboarding", step: "trial" },
      { screen: "library", resultCount: 0 },
      { screen: "eventSummary" },
      { screen: "collection", owned: 0 },
      { screen: "me", notes: 0 },
      { screen: "me", notes: 5 },
      { screen: "settings" },
      { screen: "sim", phase: "done" },
      { screen: "sim", phase: "done", rare: true },
      { screen: "daily", phase: "done" },
      { screen: "team", state: "ready" },
      { screen: "team", state: "ready", reached: true },
      { screen: "team", state: "error" },
      { screen: "rag", view: "limit" },
      { screen: "notFound" },
      { screen: "serverError" },
    ];
    const poses = all.map((s) => mascotFor(s)?.pose);
    for (const banned of ["fe_02", "fe_04", "po_19"]) expect(poses).not.toContain(banned);
    expect(poses.every(Boolean)).toBe(true);
  });
});
