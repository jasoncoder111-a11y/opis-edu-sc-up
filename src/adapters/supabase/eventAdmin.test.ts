import { describe, expect, it, vi } from "vitest";

vi.mock("./adminSession", () => ({ adminSession: async () => null }));

import { toAdminCauses, toAdminEvent, toAdminLessons } from "./eventAdmin";

describe("toAdminEvent", () => {
  it("DB 행을 화면 값으로, 모르는 상태는 초안", () => {
    expect(
      toAdminEvent({
        id: "e1",
        source_folder: "2025-09-19_월성2호기",
        event_date: "2025-09-19",
        unit: "월성2호기",
        title: "제목",
        ines_grade: 1,
        safety_culture_upgrade: true,
        status: "hidden",
      }),
    ).toEqual({
      id: "e1",
      folder: "2025-09-19_월성2호기",
      eventDate: "2025-09-19",
      unit: "월성2호기",
      title: "제목",
      inesGrade: 1,
      safetyCultureUpgrade: true,
      status: "draft",
    });
  });
});

describe("toAdminCauses", () => {
  it("직접 → 기여 → 근본 순, 정해진 태그만, 모양이 다른 행은 버린다", () => {
    const causes = toAdminCauses([
      { id: "c3", level: "root", analyst: "kins", description: "근본", cause_tags: ["CAP"], status: "published" },
      { id: "c1", level: "direct", analyst: "operator", description: "직접", cause_tags: ["절차 준수", "모름"], status: "draft" },
      { id: "c9", level: "other", analyst: "operator", description: "이상한 행", cause_tags: [] },
    ]);
    expect(causes.map((c) => c.id)).toEqual(["c1", "c3"]);
    expect(causes[0]).toEqual({ id: "c1", level: "direct", analyst: "operator", description: "직접", tags: ["절차 준수"], published: false });
    expect(causes[1].published).toBe(true);
  });
});

describe("toAdminLessons", () => {
  it("정해진 태그만 남기고, 글이 없는 행은 버린다", () => {
    const lessons = toAdminLessons([
      { id: "l1", text: "교훈", cause_tags: ["절차 준수", "모름"], status: "published" },
      { id: "l2", text: null, cause_tags: ["CAP"], status: "draft" },
      { id: "l3", text: "태그 없음", cause_tags: null, status: "draft" },
    ]);
    expect(lessons).toEqual([
      { id: "l1", text: "교훈", tags: ["절차 준수"], published: true },
      { id: "l3", text: "태그 없음", tags: [], published: false },
    ]);
  });
});
