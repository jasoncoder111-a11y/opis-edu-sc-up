import { describe, expect, it } from "vitest";
import { displayOrder } from "./choiceOrder";

const scene = (n: number) => ["a", "b", "c"].map((x) => ({ id: `s${n}${x}`, isBest: x === "b" }));

describe("displayOrder", () => {
  it("같은 선택지는 언제나 같은 순서 (서버·화면·다시 보기 일치)", () => {
    expect(displayOrder(scene(1)).map((c) => c.id)).toEqual(displayOrder(scene(1)).map((c) => c.id));
    // 들어온 순서가 달라도 결과는 같다
    expect(displayOrder([...scene(1)].reverse()).map((c) => c.id)).toEqual(displayOrder(scene(1)).map((c) => c.id));
  });

  it("빠지거나 늘어나는 선택지 없이 순서만 바꾼다", () => {
    const out = displayOrder(scene(2));
    expect(out).toHaveLength(3);
    expect(new Set(out.map((c) => c.id))).toEqual(new Set(["s2a", "s2b", "s2c"]));
  });

  it("작성 때 정답이 늘 가운데여도 화면에서는 세 자리에 흩어진다", () => {
    const counts = [0, 0, 0];
    for (let n = 1; n <= 300; n++) counts[displayOrder(scene(n)).findIndex((c) => c.isBest)]++;
    for (const k of counts) expect(k).toBeGreaterThan(60); // 기대값 100, 한 자리 몰림 없음
  });

  it("원래 배열을 바꾸지 않는다", () => {
    const original = scene(3);
    displayOrder(original);
    expect(original.map((c) => c.id)).toEqual(["s3a", "s3b", "s3c"]);
  });
});
