import { describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheTag: () => {} }));

import { toEventCorrections } from "./eventCorrections";

describe("toEventCorrections", () => {
  it("폴더(앱 사건 id)와 안전문화 값만, 모양이 다른 행은 버린다", () => {
    expect(
      toEventCorrections([
        { source_folder: "2025-09-19_월성2호기", safety_culture_upgrade: true },
        { source_folder: null, safety_culture_upgrade: true },
        { source_folder: "", safety_culture_upgrade: false },
        { source_folder: "2024-01-01_한빛1호기", safety_culture_upgrade: "yes" },
      ]),
    ).toEqual([{ id: "2025-09-19_월성2호기", safetyCultureUpgrade: true }]);
  });
});
