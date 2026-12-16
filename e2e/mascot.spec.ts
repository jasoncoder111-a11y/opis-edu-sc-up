// 캐릭터 웅찌 배치·안티패턴 점검 (T10.7, docs/10_캐릭터_웅찌_적용계획 4·5절).
// 캐릭터 이미지는 저장소에 없다. 로컬 모드에서는 /api/mascot/*가 404라 웅찌가 사라져야 하고,
// 배치를 볼 때는 요청을 가로채 테스트 실행 중에 만든 1x1 투명 PNG(캐릭터 아님)를 돌려준다.
import { deflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

const SIM = "/sim/wolseong2-2025-maintenance-sample";
const PICKS = ["덮개 볼트를 풀기 시작한다", "작업을 멈추고 보고한 뒤", "해빙까지 감시할 담당", "수위 감소를 근거로"];

function crc32(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** 1x1 투명 PNG (실행 중 생성하는 자리표시자, 캐릭터 그림 아님) */
function placeholderPng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8; // 비트 깊이
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.from([0, 0, 0, 0, 0]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** 웅찌 요청을 자리표시자로 채우고, 요청된 이름을 모은다 */
async function stubMascot(page: Page): Promise<string[]> {
  const requested: string[] = [];
  const png = placeholderPng();
  await page.route("**/api/mascot/*", (route) => {
    requested.push(new URL(route.request().url()).pathname.split("/").pop()!);
    return route.fulfill({ status: 200, contentType: "image/png", body: png });
  });
  return requested;
}

const mascots = (page: Page) => page.locator("[data-mascot]");

test.describe("웅찌 이미지 라우트", () => {
  test("로컬 모드·목록 밖 이름은 본문 없는 404", async ({ request }) => {
    for (const name of ["po_01", "ds_10", "po_21", "evil", "po_01.webp"]) {
      const res = await request.get(`/api/mascot/${name}`);
      expect(res.status(), name).toBe(404);
      expect((await res.body()).length, name).toBe(0);
    }
  });

  test("이미지를 못 불러오면 웅찌가 사라지고 문구만 남는다 (깨진 그림 없음)", async ({ page }) => {
    const failed = page.waitForResponse((r) => r.url().includes("/api/mascot/") && r.status() === 404);
    await page.goto("/onboarding");
    await failed;
    await expect(mascots(page)).toHaveCount(0);
    await expect(page.locator('img[src^="/api/mascot/"]')).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "어떤 일을 하시나요?" })).toBeVisible();
  });
});

test.describe("웅찌 배치", () => {
  test("화면마다 정해진 자세 하나, 장식이라 스크린리더에서 숨기고 크기 상한을 지킨다", async ({ page }) => {
    await stubMascot(page);
    const cases: [string, RegExp][] = [
      ["/", /^po_0[13]$/], // 손흔들며 인사 또는 밤 교대 앉아있기
      ["/onboarding", /^po_20$/], // 참여를 유도하는 자세
      ["/onboarding/trial", /^po_15$/], // 체험 시나리오 시작 전: 고개숙여 인사 (T9.3)
      ["/collection", /^po_16$/], // 빈 도감: 빼꼼
      ["/me", /^po_14$/], // 노트 없음: 엄지 척
      ["/me/settings", /^po_18$/], // 정보 머리: 경청하는 자세
      ["/me/settings/guide", /^po_18$/], // 사용법 머리: 경청하는 자세 (T9.6)
      ["/no-such-page", /^po_16$/], // 404: 빼꼼
    ];
    for (const [path, pose] of cases) {
      await page.goto(path);
      await expect(mascots(page), path).toHaveCount(1);
      await expect(mascots(page)).toHaveAttribute("data-mascot", pose);
      const img = mascots(page).locator("img");
      await expect(img).toHaveAttribute("alt", "");
      await expect(img).toHaveAttribute("aria-hidden", "true");
      const box = await img.boundingBox();
      expect(box!.width, path).toBeLessThanOrEqual(80.5); // 등장 움직임 중 소수점 오차
      expect(box!.height, path).toBeLessThanOrEqual(80.5);
    }
  });

  test("빈 검색 결과에는 관찰, 결과가 있으면 없다", async ({ page }) => {
    await stubMascot(page);
    await page.goto("/events");
    await expect(page.getByRole("link", { name: /중수/ }).first()).toBeVisible();
    await expect(mascots(page)).toHaveCount(0);
    await page.getByRole("searchbox", { name: "사건 검색" }).fill("없는검색어zzz");
    await expect(page.getByText("조건에 맞는 사건이 없어요")).toBeVisible();
    await expect(mascots(page)).toHaveAttribute("data-mascot", "po_08");
  });

  test("시뮬레이션 시작 전·장면·결과 시트(오답 포함)에는 없고, 완료 화면에만 나온다", async ({ page }) => {
    const requested = await stubMascot(page);
    await page.goto(SIM);
    await expect(page.getByRole("button", { name: "시작하기" })).toBeVisible();
    await expect(mascots(page)).toHaveCount(0);
    await page.getByRole("button", { name: "시작하기" }).click();

    for (const [i, label] of PICKS.entries()) {
      await expect(page.getByText("지금 알 수 있는 정보")).toBeVisible();
      await expect(mascots(page), `장면 ${i + 1}`).toHaveCount(0);
      await page.getByRole("button", { name: new RegExp(label) }).click();
      await expect(page.getByText("실제로는…")).toBeVisible();
      // 첫 장면은 최선이 아닌 선택(오답 결과 시트)
      if (i === 0) await expect(page.getByText("더 나은 선택")).toBeVisible();
      await expect(mascots(page), `결과 시트 ${i + 1}`).toHaveCount(0);
      expect(requested, "장면 중에는 웅찌 이미지를 요청하지도 않는다").toEqual([]);
      await page.getByRole("button", { name: /^(다음 →|결과 보기)$/ }).click();
    }

    await expect(page.getByText("4개 장면 중 3개를 짚었어요")).toBeVisible();
    await expect(mascots(page)).toHaveCount(1);
    await expect(mascots(page)).toHaveAttribute("data-mascot", /^(po_04|fe_08)$/);
  });

  test("설정에서 캐릭터 보이기를 끄면 모든 화면에서 사라지고 이미지도 요청하지 않는다", async ({ page }) => {
    const requested = await stubMascot(page);
    await page.goto("/me/settings");
    const toggle = page.getByRole("switch", { name: "캐릭터 보이기" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await expect(mascots(page)).toHaveCount(1);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await expect(mascots(page)).toHaveCount(0);

    requested.length = 0;
    for (const path of ["/", "/onboarding", "/collection", "/me", "/no-such-page"]) {
      await page.goto(path);
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(mascots(page), path).toHaveCount(0);
    }
    expect(requested).toEqual([]);

    await page.goto("/me/settings");
    await page.getByRole("switch", { name: "캐릭터 보이기" }).click();
    await page.goto("/onboarding");
    await expect(mascots(page)).toHaveCount(1);
  });

  test("등장 움직임은 0.5초 이하 1회, 모션 줄이기면 움직이지 않는다", async ({ page }) => {
    await stubMascot(page);
    await page.goto("/onboarding");
    await expect(mascots(page)).toHaveCount(1);
    const motion = () =>
      mascots(page).evaluate((el) => {
        const cs = getComputedStyle(el);
        return { name: cs.animationName, duration: parseFloat(cs.animationDuration), count: cs.animationIterationCount };
      });
    const normal = await motion();
    expect(normal.name).toBe("mascot-in");
    expect(normal.duration).toBeLessThanOrEqual(0.5);
    expect(normal.count).toBe("1");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await expect(mascots(page)).toHaveCount(1);
    expect((await motion()).name).toBe("none");
  });
});
