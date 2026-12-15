/**
 * 그림(아이콘·공유 이미지·매니페스트)에 쓰는 색. 화면은 globals.css 토큰을 쓰지만,
 * next/og 그림과 매니페스트는 CSS 변수를 읽지 못해 같은 값(05_UXUI 2절)을 여기 한 곳에 둔다.
 */
export const BRAND = {
  bg: "#F7F8FA",
  surface: "#FFFFFF",
  ink: "#111827",
  inkSub: "#6B7280",
  line: "#E5E7EB",
  primary: "#3B5BFD",
  onPrimary: "#FFFFFF",
  primarySoft: "#EEF2FF",
  /** 안전문화 칩: 화면의 bg-culture/15 + text-sky-700과 같은 모양 */
  cultureSoft: "#E1F5FE",
  cultureInk: "#0369A1",
} as const;
