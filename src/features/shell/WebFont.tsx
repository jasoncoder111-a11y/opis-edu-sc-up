"use client";
// Pretendard 글꼴(05_UXUI 2절)을 하이드레이션 뒤에 불러온다 (T8.3).
// 첫 화면 CSS에 넣으면 한글 글꼴 조각(약 250KB)이 우선순위 낮은 JS와 대역폭을 다퉈 홈 LCP가 늦어진다.
// 그사이 글자는 시스템 글꼴로 먼저 보이고(font-display: swap), 글꼴이 오면 바뀐다.
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";

export default function WebFont() {
  return null;
}
