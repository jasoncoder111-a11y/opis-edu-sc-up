"""근거 대조: 핵심 토큰이 인용 쪽에 없으면 그 토큰이 적힌 쪽을 덧붙이고, 내용 일치율이 낮으면 경고한다."""
from __future__ import annotations

import pytest

from pipeline.grounding import (
    PageIndex,
    budget_sources,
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
