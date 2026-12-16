/**
 * 로고 "?!" 도형 (64×64 격자, 12_브랜딩 2-1절). 글꼴 없이 선·점으로 그린다.
 * ? = 판단해 보기, ! = 결과로 깨닫기. src/app/icon.svg와 같은 값 — 바꾸면 icon.svg도 고치고 npm run gen:icons
 */
export const MARK_QUESTION = "M18 22.5a8.5 8.5 0 1 1 13 7.2c-2.6 1.6-4 3.4-4 6.3v1";
export const MARK_BANG = "M45.5 17.5v19";
export const MARK_DOTS = [
  [27, 46],
  [45.5, 46],
] as const;
export const MARK_DOT_R = 3.9;
