"""T2.3 parse: 실제 월성2 PDF로 쪽별 텍스트·섹션 분할을 확인한다."""
from __future__ import annotations

from pipeline.parse import _is_successor, split_sections
from pipeline.schemas import Page, ParsedEvent


def test_두_문서를_쪽별로_읽는다(parsed: ParsedEvent) -> None:
    inv, grade = parsed.doc("investigation"), parsed.doc("grade")
    assert inv is not None and grade is not None
    assert inv.page_count == 40 and len(inv.pages) == 40
    assert grade.page_count == 18
    assert [p.page for p in inv.pages] == list(range(1, 41))
    assert len(inv.sha256) == 64
    # 인쇄된 쪽 표기("- 3 -")와 PDF 물리 쪽은 다르다. 인용은 물리 쪽을 쓴다
    assert inv.pages[4].label == "3"
    assert "1. 개요" in inv.pages[4].text


def test_섹션_번호_기준으로_나눈다(parsed: ParsedEvent) -> None:
    inv = parsed.doc("investigation")
    assert inv is not None
    by_num = {s.number: s for s in inv.sections}
    assert by_num["0"].start_page == 1  # 표지·요약
    assert by_num["2.2"].title.startswith("사건 전개과정") and by_num["2.2"].start_page == 5
    assert by_num["3.2.1"].start_page == 11
    assert by_num["3.7"].title.startswith("재발방지대책")
    assert by_num["붙임 1"].title == "사건전개 개략도"
    # 본문 인용(절차서 "2.0 감속재 유출시")과 붙임 목록("5. ...")은 섹션이 아니다
    assert "2.0" not in by_num and "5" not in by_num
    # 섹션 순서 = 쪽 순서
    starts = [s.start_page for s in inv.sections]
    assert starts == sorted(starts)


def test_등급평가_로마숫자_장(parsed: ParsedEvent) -> None:
    grade = parsed.doc("grade")
    assert grade is not None
    nums = [s.number for s in grade.sections]
    assert "I" in nums and "II" in nums and "4.1" in nums and "2.3" in nums
    assert grade.sections_on(7)[-1].number == "4.1"


def test_번호_순서_규칙() -> None:
    assert _is_successor(None, (1,))
    assert not _is_successor(None, (2,))
    assert _is_successor((2, 2), (3,))
    assert _is_successor((3, 2, 4), (3, 3))
    assert _is_successor((3,), (3, 1))
    assert not _is_successor((3, 2, 3), (2, 0))


def test_섹션이_없으면_전체가_표지_요약() -> None:
    secs = split_sections([Page(page=1, text="제목만 있음"), Page(page=2, text="본문")])
    assert [(s.number, s.start_page, s.end_page) for s in secs] == [("0", 1, 2)]
