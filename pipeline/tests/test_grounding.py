"""근거 대조: 핵심 토큰이 인용 쪽에 없으면 그 토큰이 적힌 쪽을 덧붙이고, 내용 일치율이 낮으면 경고한다."""
from __future__ import annotations

import pytest

from pipeline.grounding import (
    PageIndex,
    budget_sources,
    prune_citations,
    repair_citations,
    support_warning,
)
from pipeline.schemas import ParsedEvent


@pytest.fixture(scope="module")
def index(parsed: ParsedEvent) -> PageIndex:
    return PageIndex(parsed)


def test_수치가_인용_쪽에_없으면_적힌_쪽을_덧붙인다(index: PageIndex) -> None:
    cites = [{"document": "investigation", "page": 11}]
    notes = repair_citations("causes[0]", "감속재 수위가 7,436 mm에서 멈췄다", cites, index)
    assert {"document": "investigation", "page": 7} in cites  # 같은 문서의 가장 가까운 쪽
    assert notes and "7436mm" in notes[0]


def test_드문_약어와_기기번호도_대조한다(index: PageIndex) -> None:
    cites = [{"document": "investigation", "page": 23}]
    repair_citations("actions[4]", "수집된 COG 운전경험 분석 프로세스 개선, 누설감지기(ME-28) 이설", cites, index)
    pages = {c["page"] for c in cites}
    assert 24 in pages  # COG·ME-28 모두 24쪽에 있다 → 한 쪽만 더해도 둘 다 충족
    assert len(cites) == 2


def test_흔한_약어와_원문에_없는_값은_건드리지_않는다(index: PageIndex) -> None:
    assert "INES" not in index.rare_acronyms
    cites = [{"document": "investigation", "page": 11}]
    assert repair_citations("x", "INES 등급 검토, 누설량 999.9 kg", cites, index) == []
    assert cites == [{"document": "investigation", "page": 11}]


def test_이미_맞는_인용은_그대로(index: PageIndex) -> None:
    cites = [{"document": "investigation", "page": 7}]
    assert repair_citations("x", "04:32 감속재 펌프(3211-P4) 정지 후 7,436 mm", cites, index) == []


def _lines(index: PageIndex, page: int, n: int = 2) -> list[str]:
    """그 쪽 원문에서 한글이 충분한 줄 n개 (발췌·해설 대역)."""
    out = [ln.strip() for ln in index.text(("investigation", page)).splitlines() if len(ln.strip()) >= 25]
    return out[3 : 3 + n]


def test_발췌가_없는_인용_쪽과_중복_인용은_뺀다(index: PageIndex) -> None:
    """평가자 감점은 누락보다 과잉 인용('해당 문구는 14쪽에만 있음 → 15쪽 인용 삭제')에 몰려 있었다."""
    a, b = _lines(index, 14)
    cites = [{"document": "investigation", "page": 14}, {"document": "investigation", "page": 20},
             {"document": "investigation", "page": 14, "section": "3.2"}]
    notes = prune_citations("s1/s1a", f"{a} {b}", cites, [a], index)
    assert cites == [{"document": "investigation", "page": 14}]
    assert any("20쪽 인용 삭제" in n for n in notes) and any("중복 인용 삭제" in n for n in notes)


def test_기준_쪽이_없으면_인용을_빼지_않는다(index: PageIndex) -> None:
    a, b = _lines(index, 14)
    cites = [{"document": "investigation", "page": 14}, {"document": "investigation", "page": 20}]
    assert prune_citations("x", f"{a} {b}", cites, [], index) == []  # 발췌가 없으면 어느 쪽이 맞는지 모른다
    assert prune_citations("x", f"{a} {b}", cites, ["원문 어디에도 없는 발췌 문장입니다"], index) == []
    assert len(cites) == 2


def test_수치가_그_쪽에만_있거나_내용을_혼자_설명하면_남긴다(index: PageIndex) -> None:
    a, b = _lines(index, 14)
    cites = [{"document": "investigation", "page": 14}, {"document": "investigation", "page": 7}]
    assert not index.has(("investigation", 14), "q:7436mm")
    assert prune_citations("x", f"{a} 감속재 수위가 7,436 mm에서 멈췄다", cites, [a], index) == []
    c, d = _lines(index, 20)
    cites = [{"document": "investigation", "page": 14}, {"document": "investigation", "page": 20}]
    assert prune_citations("x", f"{a} {c} {d}", cites, [a], index) == [] and len(cites) == 2


def test_시나리오_인용_보정은_약어만으로_쪽을_덧붙이지_않는다(index: PageIndex) -> None:
    """'HPJB'가 적힌 요약 쪽을 덧붙였다가 평가자가 '그 쪽에는 해당 내용이 없음 → 삭제'로 지적했다."""
    cites = [{"document": "investigation", "page": 23}]
    assert repair_citations("s1/s1a", "수집된 COG 운전경험 분석 프로세스 개선", cites, index, acronyms=False) == []
    assert repair_citations("s1/s1a", "수집된 COG 운전경험 분석 프로세스 개선", cites, index)  # 구조화는 그대로


def test_내용_일치율이_낮으면_경고와_가까운_쪽(index: PageIndex) -> None:
    claim = "감속재정화계통 누설감지기(ME-28)를 설계도면과 일치되도록 이설 설치"
    w = support_warning("actions[5]", claim, [("investigation", 11)], index, 0.5)
    assert w and "investigation 24쪽" in w
    assert support_warning("actions[5]", claim, [("investigation", 24)], index, 0.5) is None


def test_원문_예산(index: PageIndex) -> None:
    refs = [("investigation", p) for p in range(5, 25)] + [("grade", 5)] * 3
    full = budget_sources(index, refs, budget_chars=10**6)
    assert len(full) == 21 and all("text" in s for s in full)  # 12쪽 제한 없이 모두
    assert [s["page"] for s in full if s["document"] == "investigation"] == list(range(5, 25))
    small = budget_sources(index, refs, budget_chars=3000)
    kept = [s for s in small if "text" in s]
    assert ("grade", 5) in {(s["document"], s["page"]) for s in kept}  # 가장 많이 인용된 쪽부터
    assert any(s.get("omitted") for s in small) and sum(len(s["text"]) for s in kept) <= 3000
