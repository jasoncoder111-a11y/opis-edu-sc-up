"""OPIS 어댑터: 손으로 쓴 작은 HTML로 해석·재시도를 오프라인 검사 (실제 사이트 요청 없음).

HTML 모양은 추정(02_브레인스토밍 0절: 목록 → 상세의 [사고고장정보] 조사보고서 + [사건등급평가] 의결안건)이다.
메타 값은 저장소 data/index.csv의 eventSeqn 1029 행을 옮겼다.
"""
from __future__ import annotations

from datetime import date

import httpx
import pytest

from pipeline.collect import DocLink, SourceError, index_row, read_index
from pipeline.config import INDEX_CSV
from pipeline.opis import ATTEMPTS, OpisSource, parse_detail, parse_list

BASE = "https://opis.example/list?page={page}"

LIST_P1 = """
<table><thead><tr><th>번호</th><th>사건명</th><th>발생일</th></tr></thead><tbody>
<tr><td>1</td><td><a href="/event/view?eventSeqn=2001">한빛1호기 가상 사건</a></td><td>2026.10.01</td></tr>
<tr><td>2</td><td><a href="#" onclick="fn_view('eventSeqn','2002');return false;">하나로 가상 사건</a></td><td>2026-09-01</td></tr>
<tr><td>3</td><td><a href="/event/view?eventSeqn=1029">월성2호기 감속재정화계통 필터 상부 덮개를 통한 중수누설</a></td><td>2025-09-19</td></tr>
</tbody></table>
<a href="/event/view?eventSeqn=2001">중복 링크</a>
"""
LIST_P2 = """<table><tr><td><a href="/event/view?eventSeqn=900">옛 사건</a></td><td>2019-01-02</td></tr></table>"""
LIST_EMPTY = "<table><tr><td>자료가 없습니다</td></tr></table>"

DETAIL_1029 = """
<html><head><script>var x = "<td>무시</td>";</script></head><body>
<h3>[사고고장정보]</h3>
<table>
 <tr><th>사건명</th><td>월성2호기 감속재정화계통 필터 상부 덮개를 통한 중수누설</td></tr>
 <tr><th>발생 일시</th><td>2025.09.19 12:03</td><th>호기</th><td>월성 2호기</td></tr>
</table>
<p>첨부: <a href="/file/down?atchId=A1">보고서.pdf</a></p>
<h3>[사건등급평가]</h3>
<table>
 <tr><th>사건등급</th><td>1 등급</td></tr>
 <tr><th>안전문화 결여 등급상향</th><td>예</td></tr>
 <tr><th>안건번호</th><td>125-1 (제2026-1차)</td></tr>
</table>
<p><a href="/file/down?atchId=B2">의결안건.pdf</a></p>
</body></html>
"""


def test_parse_list_reads_seqn_date_and_dedupes() -> None:
    items = parse_list(LIST_P1, BASE.format(page=1))
    assert [e.external_id for e in items] == ["2001", "2002", "1029"]
    assert items[0].occurred_on == date(2026, 10, 1)
    assert items[0].detail_url == "https://opis.example/event/view?eventSeqn=2001"
    assert items[1].detail_url is None  # javascript 링크 → 상세 주소 템플릿 필요
    assert items[1].title == "하나로 가상 사건"


def test_parse_detail_reproduces_existing_index_row() -> None:
    """기존 35건 재현: 상세 해석 → index.csv 행이 저장소의 1029 행과 같다."""
    d = parse_detail(DETAIL_1029, "https://opis.example/event/view?eventSeqn=1029", "1029")
    assert [(x.kind, x.url) for x in d.documents] == [
        ("investigation", "https://opis.example/file/down?atchId=A1"),
        ("grade", "https://opis.example/file/down?atchId=B2"),
    ]
    row = next(r for r in read_index(INDEX_CSV) if r["OPIS_eventSeqn"] == "1029")
    assert index_row(d, "2025-09-19_월성2호기") == [row[h] for h in row]


def test_parse_detail_missing_fields_is_structure_error() -> None:
    with pytest.raises(SourceError, match="구조 변경"):
        parse_detail("<table><tr><th>사건명</th><td>x</td></tr></table>", "https://opis.example/", "1")


def _source(handler, **kw) -> tuple[OpisSource, list[float]]:
    slept: list[float] = []
    client = httpx.Client(transport=httpx.MockTransport(handler))
    return OpisSource(BASE, "https://opis.example/view?eventSeqn={seqn}", client=client,
                      sleep=slept.append, clock=lambda: 0.0, **kw), slept


def test_list_events_pages_until_older_than_since() -> None:
    pages = {"1": LIST_P1, "2": LIST_P2, "3": LIST_EMPTY}
    seen: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req.url.params["page"])
        return httpx.Response(200, text=pages[req.url.params["page"]])

    src, slept = _source(handler)
    items = src.list_events(date(2021, 1, 1))
    assert seen == ["1", "2"]  # 2쪽은 모두 since 이전 → 3쪽 안 읽음
    assert [e.external_id for e in items] == ["2001", "2002", "1029", "900"]
    assert slept and all(s > 0 for s in slept)  # 요청 간 간격


def test_get_retries_5xx_and_transport_errors_then_succeeds() -> None:
    calls = {"n": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        calls["n"] += 1
        if calls["n"] == 1:
            raise httpx.ConnectTimeout("느림", request=req)
        if calls["n"] == 2:
            return httpx.Response(503)
        return httpx.Response(200, content=b"%PDF-1.7 ...")

    src, slept = _source(handler)
    assert src.download(DocLink("grade", "https://opis.example/f")) == b"%PDF-1.7 ..."
    assert calls["n"] == 3
    assert 2.0 in slept and 4.0 in slept  # 백오프


def test_get_gives_up_after_attempts_and_rejects_non_pdf() -> None:
    src, _ = _source(lambda req: httpx.Response(500))
    with pytest.raises(SourceError, match=f"{ATTEMPTS}회"):
        src.list_events(date(2021, 1, 1))

    src, _ = _source(lambda req: httpx.Response(200, text="<html>로그인</html>"))
    with pytest.raises(SourceError, match="PDF가 아님"):
        src.download(DocLink("grade", "https://opis.example/f"))


def test_detail_uses_template_for_javascript_links() -> None:
    urls: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        urls.append(str(req.url))
        return httpx.Response(200, text=DETAIL_1029)

    src, _ = _source(handler)
    item = parse_list(LIST_P1, BASE.format(page=1))[1]
    src.fetch_detail(item)
    assert urls == ["https://opis.example/view?eventSeqn=2002"]



@pytest.mark.parametrize(("value", "expected"), [
    ("예", "1"), ("해당", "1"), ("상향", "1"), ("Y", "1"),
    ("해당없음", "0"), ("해당 없음", "0"), ("해당사항 없음", "0"), ("상향 없음", "0"), ("아니오", "0"), ("N", "0"),
])
def test_safety_culture_negative_wording_is_not_upgrade(value: str, expected: str) -> None:
    html = DETAIL_1029.replace("<td>예</td>", f"<td>{value}</td>")
    d = parse_detail(html, "https://opis.example/event/view?eventSeqn=1029", "1029")
    assert index_row(d, "x")[5] == expected
