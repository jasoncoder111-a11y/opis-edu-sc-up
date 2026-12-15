// 로고 SVG(src/app/icon.svg)에서 PNG 아이콘을 만든다 (12_브랜딩_로고_OG계획 3절). 로고를 바꾸면 다시 실행해 커밋한다.
// 만드는 것: src/app/favicon.ico(16·32), src/app/apple-icon.png(180), public/icons/icon-192·512.png, maskable-512.png
// 사용: npm run gen:icons  (Playwright 크로미움 필요: npx playwright install chromium)
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { chromium } from "@playwright/test";

const svg = await readFile("src/app/icon.svg", "utf8");
// 홈 화면·마스커블 아이콘은 기기가 모서리를 깎으므로 둥근 모서리 없이 꽉 채운다.
// 도형은 중심에서 반지름 23(64 기준) 안에 있어 마스커블 안전 영역(반지름 25.6) 안에 들어간다.
const fullBleed = svg.replace('rx="14"', 'rx="0"');

const browser = await chromium.launch();
const page = await browser.newPage({ colorScheme: "light", deviceScaleFactor: 1 });
async function png(source, size) {
  await page.setViewportSize({ width: size, height: size });
  const url = `data:image/svg+xml;base64,${Buffer.from(source).toString("base64")}`;
  await page.setContent(`<style>*{margin:0}</style><img src="${url}" width="${size}" height="${size}" style="display:block">`);
  await page.locator("img").evaluate((img) => img.decode());
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

/** PNG를 그대로 담는 ICO (Windows Vista+·모든 현대 브라우저 지원) */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(size, e);
    header.writeUInt8(size, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(data.length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

await mkdir("public/icons", { recursive: true });
await writeFile("src/app/favicon.ico", ico([{ size: 16, data: await png(svg, 16) }, { size: 32, data: await png(svg, 32) }]));
await writeFile("src/app/apple-icon.png", await png(fullBleed, 180));
await writeFile("public/icons/icon-192.png", await png(svg, 192));
await writeFile("public/icons/icon-512.png", await png(svg, 512));
await writeFile("public/icons/maskable-512.png", await png(fullBleed, 512));
await browser.close();
console.log("아이콘 생성 완료");
