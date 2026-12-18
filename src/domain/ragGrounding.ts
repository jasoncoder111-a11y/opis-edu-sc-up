/**
 * RAG 답변 문장이 인용한 근거와 맞는지 보는 검사 (T4.3, 04_TRD 7절 후처리). 순수·결정적 함수만 둔다 (모델 호출 없음).
 *
 * `checkAnswer`(rag.ts)는 "인용 번호가 검색된 근거를 가리키는가"까지만 본다. 여기서는 인용이 있는 문장마다
 * 그 문장이 인용한 근거(여러 개면 합친 글, 근거의 사건 표시·절 제목 포함)와 대어 본다:
 *   1. 수치: 문장의 숫자는 인용한 근거에 있어야 한다 (날짜·시각은 연·월·일·시·분 조각으로도 맞춰 본다)
 *   2. 수치+단위: "3.5 MPa", "10분", "2대"처럼 단위가 붙은 수치는 근거에도 같은 수치·같은 단위로 있어야 한다
 *   3. 영문 용어: "LOCA", "CEDM" 같은 영문 약어·용어는 근거에 있어야 한다
 *   4. 한글 낱말: 어절의 앞 두 글자 이상(어간)이 근거에 있는 비율이 GROUNDING_MIN_COVERAGE 이상이어야 한다.
 *      한국어는 어미·조사가 바뀌므로("정지한 후" → "정지했습니다") 어절 전체가 아니라 앞부분(어간)으로 맞춘다.
 *      "이후·따라서·했습니다"처럼 어느 문장에나 오는 말은 세지 않는다.
 * 하나라도 어긋나면 문제 문장을 돌려주고, answer.ts가 기존 흐름(문제를 알려 1회 재시도 → 실패하면 폐기)으로 처리한다.
 * 의미까지 판단하지는 않는다: 근거의 낱말을 섞어 다른 뜻을 만든 문장(예: "정지하지 않았다")은 걸러지지 않을 수 있다.
 */
import type { RagAnswer, RagCheck, RagSource } from "./rag";

/** 한글 어절 중 근거에 어간이 있어야 하는 최소 비율. 테스트(ragGrounding.test.ts)로 정했다 */
export const GROUNDING_MIN_COVERAGE = 0.6;
/** 어간으로 볼 최소 글자 수 (한글 2글자 = 대부분의 한자어 명사·동사 어근) */
export const GROUNDING_MIN_STEM = 2;

/** 어느 문장에나 오는 말(접속·지시·서술 보조·질문 틀)의 앞 두 글자. 비율 계산에서 뺀다 */
const GENERIC_PREFIX = new Set([
  // 서술·보조 용언
  "있었", "있습", "있는", "있다", "있으", "없었", "없습", "없는", "했습", "하였", "했다", "하여", "하는", "하고", "하며", "하기", "한다",
  "되었", "됐습", "됩니", "되어", "되는", "된다", "되며", "입니", "합니", "이었", "였습", "었습", "같습", "같은", "이루",
  // 접속·지시·시간 틀
  "이후", "이에", "이때", "이로", "이를", "이는", "이번", "이와", "그리", "그러", "그래", "그후", "하지", "또한", "따라", "따르", "따른",
  "당시", "해당", "직후", "동안", "다음", "모두", "각각", "가장", "매우", "함께", "또는", "그리고",
  // 질문·설명 틀 (근거가 아니라 답의 뼈대)
  "사건", "보고", "확인", "나타", "밝혔", "설명", "기록", "의미", "결과", "원인", "내용", "문제", "상황", "과정", "경우", "때문",
  "위해", "대한", "대해", "통해", "관련", "것으", "것이", "것을", "것은", "발생", "진행", "말합", "뜻합", "답변", "근거",
]);

/** 수치 뒤 단위. 긴 것을 앞에 둔다 (mpa가 m보다 먼저) */
const UNITS = [
  "kg/cm2", "kgf/cm2", "mpa", "kpa", "psig", "psia", "psi", "bar", "mwe", "mwt", "mw", "kw", "kv", "rpm", "gpm", "m3", "mm", "cm", "km",
  "kg", "hz", "℃", "%", "ppm", "m", "v", "a", "l",
  "시간", "개월", "호기", "단계", "등급", "초", "분", "시", "회", "대", "개", "건", "명", "차", "년", "월", "일",
] as const;
/** 날짜 단위는 근거가 "2025.09.19"처럼 쓰는 일이 많아 단위 짝을 보지 않는다 (숫자 자체는 본다) */
const DATE_UNITS = new Set(["년", "월", "일"]);
/** 시·분은 근거가 "14:30"처럼 쓰면 그 조각으로도 맞다 */
const CLOCK_UNITS = new Set(["시", "분"]);

const UNIT_RE = new RegExp(
  `(\\d+(?:[.,:]\\d+)*)\\s*(${UNITS.map((u) => u.replace(/[/]/g, "\\/")).join("|")})(?![a-z])`,
  "g",
);
const NUM_RE = /\d+(?:[.,:]\d+)*/g;
const LATIN_RE = /[a-z][a-z0-9-]*[a-z0-9]|[a-z]/g;

/** 비교용 글: 전각·호환 문자 정리, 소문자, 단위 표기 통일, 날짜 하이픈 → 점 */
export function normalizeForGrounding(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/°\s*c|도\s*c(?![a-z])/g, "℃")
    .replace(/퍼센트/g, "%")
    .replace(/(\d{4})-(\d{1,2})-(\d{1,2})/g, "$1.$2.$3")
    .replace(/(\d)\s*\.\s*(?=\d)/g, "$1.");
}

const THOUSANDS = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/;

/** 숫자 토큰 → 비교 값. 천 단위 쉼표를 빼고, 정수 조각의 앞자리 0을 뺀다 ("09" → "9", 소수 부분은 그대로) */
function canonNumber(tok: string): string {
  const t = THOUSANDS.test(tok) ? tok.replace(/,/g, "") : tok;
  if (isCompound(t)) return t.split(/([.,:])/).map((p, i) => (i % 2 === 0 ? stripZeros(p) : p)).join("");
  const [int, frac] = t.split(".");
  return frac === undefined ? stripZeros(int) : `${stripZeros(int)}.${frac}`;
}
function stripZeros(p: string): string {
  return p.replace(/^0+(?=\d)/, "");
}
/** 날짜·시각·나열처럼 조각으로 맞춰 볼 수 있는 토큰 (점이 둘 이상, 쌍점, 천 단위가 아닌 쉼표) */
function isCompound(tok: string): boolean {
  return (tok.match(/\./g)?.length ?? 0) >= 2 || tok.includes(":") || (tok.includes(",") && !THOUSANDS.test(tok));
}
function parts(tok: string): string[] {
  return tok.split(/[.,:]/).filter((p) => p !== "").map(stripZeros);
}

interface SourceIndex {
  /** 공백·문장부호를 뺀 근거 글 (어간 찾기용) */
  compact: string;
  /** 근거의 숫자 (통째) */
  numbers: Set<string>;
  /** 날짜·시각 토큰의 조각 */
  numberParts: Set<string>;
  /** 시각(쌍점) 토큰의 조각 */
  clockParts: Set<string>;
  /** "수치|단위" */
  pairs: Set<string>;
}

function compactText(t: string): string {
  return t.replace(/[^0-9a-z\p{Script=Hangul}℃%]/gu, "");
}

function indexSource(text: string): SourceIndex {
  const norm = normalizeForGrounding(text);
  const numbers = new Set<string>();
  const numberParts = new Set<string>();
  const clockParts = new Set<string>();
  for (const m of norm.matchAll(NUM_RE)) {
    const c = canonNumber(m[0]);
    numbers.add(c);
    // 날짜·시각·나열은 조각도 넣는다 ("2025.09.19" → 2025, 9, 19)
    if (isCompound(m[0])) for (const p of parts(m[0])) numberParts.add(p);
    if (m[0].includes(":")) for (const p of parts(m[0])) clockParts.add(p);
  }
  const pairs = new Set<string>();
  for (const m of norm.matchAll(UNIT_RE)) pairs.add(`${canonNumber(m[1])}|${m[2]}`);
  return { compact: compactText(norm), numbers, numberParts, clockParts, pairs };
}

/** 근거에 이 숫자가 있는가 */
function hasNumber(idx: SourceIndex, tok: string): boolean {
  const c = canonNumber(tok);
  if (idx.numbers.has(c) || idx.numberParts.has(c)) return true;
  // 문장 쪽이 날짜·시각이면 조각이 모두 근거에 있으면 된다 ("2025.9.19" ↔ "2025년 9월 19일")
  if (isCompound(tok)) return parts(tok).every((p) => idx.numbers.has(p) || idx.numberParts.has(p));
  return false;
}

/** 한글 어절의 앞부분 중 근거에 있는 가장 긴 길이 */
function stemMatch(compact: string, word: string): number {
  for (let len = word.length; len >= GROUNDING_MIN_STEM; len--) {
    if (compact.includes(word.slice(0, len))) return len;
  }
  return 0;
}

export interface GroundingResult {
  ok: boolean;
  /** 근거에 없는 숫자 */
  missingNumbers: string[];
  /** 근거와 단위가 다르거나 없는 "수치 단위" */
  missingUnits: string[];
  /** 근거에 없는 영문 용어 */
  missingTerms: string[];
  /** 근거에 어간이 없는 한글 어절 */
  unsupportedWords: string[];
  /** 세어 본 한글 어절 중 근거에 어간이 있는 비율 (센 어절이 없으면 1) */
  coverage: number;
}

/** 문장 하나를 근거 글과 대어 본다 */
export function checkSentenceGrounding(sentence: string, sourceText: string): GroundingResult {
  const idx = indexSource(sourceText);
  const norm = normalizeForGrounding(sentence).replace(/\[\d+(?:\s*,\s*\d+)*\]/g, " ");

  const missingNumbers: string[] = [];
  for (const m of norm.matchAll(NUM_RE)) {
    if (!hasNumber(idx, m[0]) && !missingNumbers.includes(m[0])) missingNumbers.push(m[0]);
  }

  const missingUnits: string[] = [];
  for (const m of norm.matchAll(UNIT_RE)) {
    const [whole, num, unit] = m;
    if (DATE_UNITS.has(unit)) continue;
    const c = canonNumber(num);
    if (idx.pairs.has(`${c}|${unit}`)) continue;
    if (CLOCK_UNITS.has(unit) && idx.clockParts.has(c)) continue;
    // 숫자 자체가 없으면 이미 missingNumbers에 있다
    if (hasNumber(idx, num) && !missingUnits.includes(whole.trim())) missingUnits.push(whole.trim());
  }

  const words = norm.split(/[^0-9a-z\p{Script=Hangul}℃%-]+/u).filter((w) => w !== "");

  const missingTerms: string[] = [];
  // 한글 조사가 붙어도("loca로") 영문 부분만 떼어 본다
  for (const m of norm.matchAll(LATIN_RE)) {
    const term = m[0].replace(/-/g, "");
    // 한 글자·단위로 쓰인 영문은 수치 검사가 본다
    if (term.length < 2 || (UNITS as readonly string[]).includes(term)) continue;
    if (!idx.compact.includes(term) && !missingTerms.includes(term)) missingTerms.push(term);
  }

  const unsupportedWords: string[] = [];
  let counted = 0;
  let supported = 0;
  for (const raw of words) {
    // 숫자가 든 어절("월성2호기", "3대")은 수치 검사가 본다. 한글만 센다
    if (/\d/.test(raw) || !/^\p{Script=Hangul}+$/u.test(raw)) continue;
    if (raw.length < GROUNDING_MIN_STEM) continue;
    if (GENERIC_PREFIX.has(raw.slice(0, 2))) continue;
    counted++;
    if (stemMatch(idx.compact, raw) >= GROUNDING_MIN_STEM) supported++;
    else unsupportedWords.push(raw);
  }
  const coverage = counted === 0 ? 1 : supported / counted;

  return {
    ok: missingNumbers.length === 0 && missingUnits.length === 0 && missingTerms.length === 0 && coverage >= GROUNDING_MIN_COVERAGE,
    missingNumbers,
    missingUnits,
    missingTerms,
    unsupportedWords,
    coverage,
  };
}

/** 인용한 근거들을 합친 글: 본문 + 절 제목 + 사건 표시(모델이 "2025.09.19 월성2호기 사건에서는"처럼 밝히므로) */
export function citedSourceText(sources: RagSource[], ns: number[]): string {
  return sources
    .filter((s) => ns.includes(s.n))
    .map((s) => [s.eventLabel, s.section ?? "", s.content].join("\n"))
    .join("\n\n");
}

/** 답변의 인용 문장마다 근거와 맞는지 보고 문제 목록을 돌려준다 (빈 배열이면 통과) */
export function groundingProblems(answer: RagAnswer, sources: RagSource[]): string[] {
  if (answer.notFound) return [];
  const problems: string[] = [];
  for (const s of answer.sentences) {
    if (s.citations.length === 0) continue;
    const ns = s.citations.map((c) => c.n);
    const g = checkSentenceGrounding(s.text, citedSourceText(sources, ns));
    if (g.ok) continue;
    const refs = ns.map((n) => `[${n}]`).join("");
    const head = `"${s.text.slice(0, 40)}"`;
    if (g.missingNumbers.length > 0) problems.push(`인용한 근거 ${refs}에 없는 수치(${g.missingNumbers.join(", ")})를 썼습니다: ${head}`);
    if (g.missingUnits.length > 0) problems.push(`인용한 근거 ${refs}와 수치·단위가 다릅니다(${g.missingUnits.join(", ")}): ${head}`);
    if (g.missingTerms.length > 0) problems.push(`인용한 근거 ${refs}에 없는 용어(${g.missingTerms.join(", ")})를 썼습니다: ${head}`);
    if (g.coverage < GROUNDING_MIN_COVERAGE) {
      problems.push(`인용한 근거 ${refs}에 없는 내용입니다(근거에 없는 말: ${g.unsupportedWords.slice(0, 5).join(", ")}): ${head}`);
    }
  }
  return problems;
}

/**
 * checkAnswer 결과에 근거 대조를 더한다. 인용 검증을 통과한 답만 대조하고, 어긋나면 실패로 바꿔
 * answer.ts의 재시도·폐기 흐름을 그대로 탄다.
 */
export function groundCheck(check: RagCheck, sources: RagSource[]): RagCheck {
  if (!check.ok) return check;
  const problems = groundingProblems(check.answer, sources);
  return problems.length === 0 ? check : { ok: false, problems };
}
