"""근거 대조 도구 (AI 호출 없음).

- PageIndex: 쪽별 원문을 비교하기 쉬운 형태로 들고 있는다 (공백·쉼표 제거, 한글 2글자 묶음).
- 주장(claim)의 핵심 토큰(시각·단위 수치·기기번호·드문 영문 약어)이 인용 쪽에 있는지 확인하고,
  없으면 그 토큰이 실제로 적힌 가장 가까운 쪽을 찾아 인용에 **덧붙인다** (repair_citations, 결정적 보정).
- 한글 2글자 묶음 일치율(support)로 인용 쪽이 주장과 맞는지 대략 본다 (경고용, 차단하지 않음).
- budget_sources: 평가·개선·작성 입력용 쪽 원문을 글자 수 예산 안에서 고른다.
"""
from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterable
from difflib import SequenceMatcher
from typing import Any

from .schemas import ParsedEvent
from .textutil import (
    acronyms_in,
    quantities_in,
    squash,
    squash_loose,
    tags_in,
    times_in,
)

Ref = tuple[str, int]

# 이보다 많은 쪽에 나오는 영문 약어(INES, KINS, CAP 등)는 근거 판별에 쓰지 않는다
ACRONYM_MAX_PAGES = 4
# 한 항목에 자동으로 덧붙이는 인용 수 상한
MAX_ADDED_CITATIONS = 3

_HANGUL = re.compile(r"[가-힣]+")


def bigrams(text: str) -> set[str]:
    out: set[str] = set()
    for w in _HANGUL.findall(text or ""):
        out.update(w[i : i + 2] for i in range(len(w) - 1))
    return out


def compact(text: str) -> str:
    # 줄 끝 공백 하나는 남긴다: PDF 줄바꿈이 낱말 경계인지(공백 있음) 낱말 중간인지 알려 준다
    return "\n".join(re.sub(r"[ \t]+", " ", ln) for ln in (text or "").splitlines() if ln.strip())


class PageIndex:
    def __init__(self, parsed: ParsedEvent) -> None:
        self.parsed = parsed
        self.refs: list[Ref] = []
        self._raw: dict[Ref, str] = {}
        self._sq: dict[Ref, str] = {}
        self._bi: dict[Ref, set[str]] = {}
        self._times: dict[Ref, set[str]] = {}
        acr_df: Counter[str] = Counter()
        for d in parsed.documents:
            for p in d.pages:
                ref = (d.kind, p.page)
                self.refs.append(ref)
                self._raw[ref] = p.text
                self._sq[ref] = squash_loose(p.text)
                self._bi[ref] = bigrams(p.text)
                self._times[ref] = times_in(p.text)
                acr_df.update(acronyms_in(p.text))
        self.rare_acronyms = {a for a, n in acr_df.items() if n <= ACRONYM_MAX_PAGES}

    def text(self, ref: Ref) -> str:
        return self._raw.get(ref, "")

    def exists(self, ref: Ref) -> bool:
        return ref in self._raw

    # ---- 핵심 토큰 ----

    def key_tokens(self, claim: str, acronyms: bool = True) -> set[str]:
        """원문 대조에 쓰는 토큰. 접두어로 종류를 구분한다 (t: 시각, q: 수치, g: 기기번호·약어).

        acronyms=False면 드문 영문 약어는 뺀다 (HPJB처럼 요약 쪽에도 나오는 말은 해설의 근거 쪽을 가리키지 못한다)."""
        toks = {f"t:{t}" for t in times_in(claim)}
        toks |= {f"q:{q}" for q in quantities_in(claim)}
        toks |= {f"g:{g}" for g in tags_in(claim)}
        if acronyms:
            toks |= {f"g:{a}" for a in acronyms_in(claim) if a in self.rare_acronyms}
        return toks

    def page_bigrams(self, ref: Ref) -> set[str]:
        return self._bi.get(ref, set())

    def has(self, ref: Ref, token: str) -> bool:
        kind, val = token.split(":", 1)
        if kind == "t":
            return val in self._times.get(ref, set())
        return squash_loose(val) in self._sq.get(ref, "")

    def pages_with(self, token: str) -> list[Ref]:
        return [r for r in self.refs if self.has(r, token)]

    def missing_tokens(self, claim: str, refs: Iterable[Ref], acronyms: bool = True) -> list[str]:
        refs = [r for r in refs if self.exists(r)]
        return sorted(t for t in self.key_tokens(claim, acronyms) if not any(self.has(r, t) for r in refs))

    # ---- 내용 일치율 ----

    def support(self, claim: str, refs: Iterable[Ref]) -> float | None:
        b = bigrams(claim)
        if len(b) < 4:  # 너무 짧으면 판단하지 않는다
            return None
        pool: set[str] = set()
        for r in refs:
            pool |= self._bi.get(r, set())
        return len(b & pool) / len(b)

    def best_page(self, claim: str) -> tuple[Ref, float] | None:
        scored = [(r, self.support(claim, [r]) or 0.0) for r in self.refs]
        if not scored:
            return None
        return max(scored, key=lambda x: x[1])


def _nearest(cands: list[Ref], cited: list[Ref]) -> Ref:
    if not cited:
        return cands[0]
    docs = {d for d, _ in cited}

    def key(r: Ref) -> tuple[int, int, int]:
        same = r[0] in docs
        dist = min((abs(r[1] - p) for d, p in cited if d == r[0]), default=999)
        return (0 if same else 1, dist, r[1])

    return min(cands, key=key)


def repair_citations(where: str, claim: str, citations: list[dict[str, Any]], index: PageIndex,
                     acronyms: bool = True) -> list[str]:
    """claim의 핵심 토큰이 인용 쪽에 없으면, 그 토큰이 적힌 가장 가까운 쪽 인용을 덧붙인다 (citations를 직접 고친다).

    원문 어디에도 없는 토큰은 고치지 않는다 (규칙 검사가 '원문에 없는 수치'로 잡는다). 돌려주는 값은 보정 기록.
    """
    notes: list[str] = []
    cited = [(c.get("document"), c.get("page")) for c in citations if isinstance(c, dict)]
    cited = [r for r in cited if isinstance(r[1], int)]
    added = 0
    for tok in index.missing_tokens(claim, cited, acronyms):
        if any(index.has(r, tok) for r in cited):  # 앞에서 덧붙인 쪽이 이미 충족
            continue
        cands = index.pages_with(tok)
        if not cands or added >= MAX_ADDED_CITATIONS:
            continue
        ref = _nearest(cands, cited)
        citations.append({"document": ref[0], "page": ref[1]})
        cited.append(ref)
        added += 1
        notes.append(f"{where}: '{tok.split(':', 1)[1]}'이(가) 적힌 {ref[0]} {ref[1]}쪽 인용 추가")
    return notes


# 발췌가 없는 인용 쪽이 해설의 한글 2글자 묶음 중 이 비율 이상을 혼자 설명하면 남긴다
PRUNE_MIN_GAIN = 0.10


def prune_citations(where: str, claim: str, citations: list[dict[str, Any]], evidence: list[str],
                    index: PageIndex, min_gain: float = PRUNE_MIN_GAIN) -> list[str]:
    """근거가 없는 인용 쪽을 뺀다 (citations를 직접 고친다). 평가자 감점이 누락보다 과잉 인용에 몰려 있었다.

    발췌(evidence)가 글자 그대로 적힌 쪽을 기준 쪽으로 본다. 기준 쪽이 하나도 없으면 아무것도 빼지 않는다.
    기준 쪽이 아닌 쪽은 다음 둘 다 아닐 때만 뺀다:
    - 해설의 시각·수치·기기번호 중 그 쪽에만 있는 것이 있다 (repair_citations가 덧붙인 쪽)
    - 다른 인용 쪽에 없는 해설 내용(한글 2글자 묶음)을 min_gain 이상 혼자 설명한다
    같은 쪽을 두 번 인용한 것도 하나로 줄인다."""
    notes: list[str] = []
    seen: set[Ref] = set()
    for c in list(citations):
        ref = (c.get("document"), c.get("page")) if isinstance(c, dict) else None
        if ref is None or not isinstance(ref[1], int):
            continue
        if ref in seen:
            citations.remove(c)
            notes.append(f"{where}: {ref[0]} {ref[1]}쪽 중복 인용 삭제")
        seen.add(ref)
    refs = [r for r in seen if index.exists(r)]
    anchored = {r for r in refs if any(evidence_found(q, [r], index) for q in evidence if isinstance(q, str))}
    b = bigrams(claim)
    if not anchored or len(b) < 4:
        return notes
    tokens = index.key_tokens(claim, acronyms=False)
    kept = sorted(refs)
    for r in sorted(set(refs) - anchored):
        others = [o for o in kept if o != r]
        if any(index.has(r, t) and not any(index.has(o, t) for o in others) for t in tokens):
            continue
        pool: set[str] = set()
        for o in others:
            pool |= index.page_bigrams(o)
        if len((b & index.page_bigrams(r)) - pool) / len(b) >= min_gain:
            continue
        kept.remove(r)
        citations[:] = [c for c in citations if not (isinstance(c, dict) and (c.get("document"), c.get("page")) == r)]
        notes.append(f"{where}: 발췌·해설 근거가 없는 {r[0]} {r[1]}쪽 인용 삭제")
    return notes


def support_warning(where: str, claim: str, refs: list[Ref], index: PageIndex, threshold: float) -> str | None:
    s = index.support(claim, refs)
    if s is None or s >= threshold:
        return None
    msg = f"{where}: 인용한 쪽 원문과 내용이 잘 맞지 않습니다 (일치율 {s:.2f})"
    best = index.best_page(claim)
    if best and best[1] >= s + 0.2 and best[0] not in refs:
        msg += f". 내용이 가장 비슷한 쪽: {best[0][0]} {best[0][1]}쪽 ({best[1]:.2f})"
    return msg + ". 원문에 있는 내용인지 확인하고, 없으면 빼거나 원문대로 고치세요"


def budget_sources(index: PageIndex, refs: Iterable[Ref], budget_chars: int = 30000) -> list[dict[str, Any]]:
    """쪽 원문 목록 [{document, page, section, text}]. 많이 인용된 쪽부터 예산 안에서 고르고, 쪽 순서로 돌려준다.

    예산을 넘어 뺀 쪽은 {document, page, omitted: true}로 남겨 '원문에 없음'으로 오해하지 않게 한다.
    """
    counts = Counter(r for r in refs if index.exists(r))
    order = sorted(counts, key=lambda r: (-counts[r], r))
    chosen: set[Ref] = set()
    used = 0
    for r in order:
        t = compact(index.text(r))
        if used + len(t) > budget_chars and chosen:
            continue
        chosen.add(r)
        used += len(t)
    out: list[dict[str, Any]] = []
    for r in sorted(counts):
        doc = index.parsed.doc(r[0])
        secs = doc.sections_on(r[1]) if doc else []
        item: dict[str, Any] = {"document": r[0], "page": r[1],
                                "section": f"{secs[-1].number} {secs[-1].title}" if secs else None}
        if r in chosen:
            item["text"] = compact(index.text(r))
        else:
            item["omitted"] = True
        out.append(item)
    return out


def squashed_in(needle: str, refs: Iterable[Ref], index: PageIndex) -> bool:
    n = squash_loose(needle)
    return any(n in squash_loose(index.text(r)) for r in refs)


def evidence_found(quote: str, refs: list[Ref], index: PageIndex) -> bool:
    """발췌가 인용 쪽 원문에 글자 그대로 있는가. 공백·쉼표·따옴표 차이는 무시, '…'로 줄인 발췌는 조각마다 확인."""
    parts = [p for p in re.split(r"…|\.\.\.", quote) if len(squash(p)) >= 4]
    return bool(parts) and all(squashed_in(p, refs, index) for p in parts)


_SKIP = re.compile(r"[\s,\-'‘’`\"“”]")


def _squash_map(text: str) -> tuple[str, list[int]]:
    """squash_loose와 같은 규칙으로 지운 문자열과, 남은 글자 각각의 원래 위치."""
    chars, pos = [], []
    for i, ch in enumerate(text):
        if not _SKIP.match(ch):
            chars.append(ch)
            pos.append(i)
    return "".join(chars), pos


def snap_quote(quote: str, refs: Iterable[Ref], index: PageIndex, min_ratio: float = 0.75) -> tuple[str, Ref, float] | None:
    """조금 바뀐 발췌를 원문에서 가장 비슷한 구간으로 바꾼다 (일치율 min_ratio 이상일 때만). (원문 구간, 쪽, 일치율)."""
    sq, _ = _squash_map(quote)
    if len(sq) < 6:
        return None
    best: tuple[str, Ref, float] | None = None
    for r in refs:
        page = index.text(r)
        sp, pos = _squash_map(page)
        m = SequenceMatcher(None, sq, sp, autojunk=False).find_longest_match(0, len(sq), 0, len(sp))
        if m.size < 4:
            continue
        slack = max(8, len(sq) // 2)  # 원문 쪽에 괄호·마스킹 등이 끼어 있어도 잡히게
        lo = max(0, m.b - m.a - slack)
        hi = min(len(sp), m.b + (len(sq) - m.a) + slack)
        blocks = [b for b in SequenceMatcher(None, sq, sp[lo:hi], autojunk=False).get_matching_blocks() if b.size >= 2]
        if not blocks:
            continue
        ratio = sum(b.size for b in blocks) / len(sq)
        start, end = lo + blocks[0].b, lo + blocks[-1].b + blocks[-1].size - 1
        if end - start + 1 > 2 * len(sq):  # 흩어진 글자를 이어 붙인 구간은 발췌가 아니다
            continue
        if ratio >= min_ratio and (best is None or ratio > best[2]):
            span = re.sub(r"\s+", " ", page[pos[start] : pos[end] + 1]).strip()
            best = (span, r, ratio)
    return best


__all__ = [
    "PageIndex", "bigrams", "budget_sources", "compact", "prune_citations", "repair_citations", "squash", "squashed_in",
    "support_warning",
]
