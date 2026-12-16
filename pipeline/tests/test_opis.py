"""OPIS 어댑터: 실제 사이트 마크업을 줄여 옮긴 작은 HTML로 해석·요청을 오프라인 검사 (실제 사이트 요청 없음).

픽스처는 실제 쪽(사고·고장 검색 결과 2026-12-16, 사건 상세 팝업 2026-12-15)에서 행 몇 개와 표만 남긴 것이다.
`onclick="f_goDetailPop('…'); return false;"` 링크, 등급 칸 뒤 공백("0 "), "(조사중)" 제목, 쪽 넘김 영역을 그대로 두었다.
"""
from __future__ import annotations

from datetime import date
from urllib.parse import parse_qs

import httpx
import pytest

from pipeline.collect import DocLink, ListedEvent, SourceError, index_row
from pipeline.opis import ATTEMPTS, DETAIL_URL, LIST_URL, OpisSource, parse_detail, parse_list


def _list_row(no: int, unit: str, when: str, title: str, seqn: str, cause: str, grade: str) -> str:
    return f"""
							<tr>
								<td>{no}</td>
								<td>{unit}</td>
								<td>{when}</td>
								<td>가동</td>
								<td>
									<a href="#none" onclick="f_goDetailPop('{seqn}'); return false;"  title="사건상세정보 새창열림">{title}</a>
								</td>
								<td>100 %</td>
								<td>1048 MWe</td>
								<td>2차</td>
								<td onMouseMove="f_showBalloon2(f_returnCont('C'));" ONMOUSEOUT="f_hideBalloon();">{cause}</td>
								<td>자동</td>
								
								<td>{grade} </td>
							</tr>"""


def _search_page(rows: str, page: int = 1) -> str:
    return f"""<html><head><script>
function f_goDetailPop(eventSeqn){{ callPopup("/accident/AccidentFailPresentDetailPop.do", "pop", {{eventSeqn : eventSeqn}}); }}
</script></head><body><form name="fm" method=post action="">
<input type="hidden" id="searchYN" name="searchYN" value="Y">
<ul><li><a href="#" onclick="f_goPage('/accident/SearchAccidentFailPresent.do');" class="">사고·고장 검색</a></li></ul>
<table class="scroll_table table_type01 table_type01_sm table_type02">
	<caption>순번, 시설, 일자, 원전상태, 사건제목, 고장계통(1차, 2차, 기타), 고장원인(인적, 기계, 전기, 계측, 외부)로 구분하여 안내합니다.</caption>
	<thead><tr>
		<th scope="col">순번</th><th scope="col">시설</th><th scope="col">일자</th><th scope="col">원전상태</th>
		<th scope="col">사건제목</th><th scope="col">원자로 출력</th><th scope="col">발전기 출력</th><th scope="col">계통</th>
		<th scope="col">원인</th><th scope="col">정지유형</th><th scope="col">등급</th>
	</tr></thead>
	<tbody>{rows}
	</tbody>
</table>
<div class="page">
	<input type='hidden' name='currentPage' id='currentPage' value='{page}'>
	<a href="#" class="on" title="현재 페이지">{page}</a>
	<a href="javascript:f_pageMove('2');" title="2페이지로 이동 ">2</a>
</div>
</form></body></html>"""


LIST = _search_page("".join([
    _list_row(1, "한울1호기 외 3개 호기", "2026-11-16 13:18", "(조사중) 한울원전 취수구 삼중수소 검출", "1036", "조사중", "평가예정"),
    _list_row(3, "한울4호기", "2026-08-19 08:50", "한울4호기 가압기 고압력에 의한 원자로 자동정지", "1034", "계측 결함", "0"),
    _list_row(4, "새울3호기", "2026-08-11 20:56", "새울3호기 80% 부하탈락시험(시운전) 중 원자로 자동정지", "1033", "인적 오류", "1"),
    _list_row(8, "한빛5호기", "2025-05-09 22:38", "한빛5호기 공기압축기 외함 환기팬 케이블 일부 소손", "1027", "기타", "-"),
]))
LIST_PAGE2 = _search_page("".join([
    _list_row(11, "신한울2호기", "2025-03-12 07:16", "신한울2호기 원자로냉각재펌프 소구경 밀봉수 주입배관 관통결함에 의한 원자로냉각재 누설", "1024", "기계 결함", "0"),
    _list_row(12, "한울2호기", "2020-12-31 23:00", "가상 옛 사건", "960", "기타", "0"),
]), page=2)
EMPTY = _search_page("")

DETAIL_1033 = """<html><head><script>var x = "<tr><th>시설</th><td>무시</td></tr>";</script></head>
<body><form name="fm" method=post action="">
<div class="popup"><div class="head"><h1>사건 상세정보</h1>
<a href="JavaScript:self.close();" class="popup_close" title="닫기">닫기</a></div>
<div class="popup_cont">
<h2>사건 상세정보</h2>
<table class="pop_table_type01 pop_table_type02 ">
<caption>관리번호, 사건발생일자, 복구일자, 시설, 고장계통, 원자로출력, 발전기출력, 고장원인, 관련문서, 사건요약으로 구분하여 안내합니다.</caption>
<colgroup><col style="width:20%" /><col style="*" /></colgroup>
<tbody>
	<tr><th scope="row" class="weight">관리번호</th><td>새울3호기-2026-02</td></tr>
	<tr>
		<th scope="row">사건발생(발견)일자</th>
		<td>2026-08-11 20:56</td>
	</tr>
	<tr><th scope="row">복구일자</th><td>-</td></tr>
	<tr><th scope="row">사건제목</th><td>새울3호기 80% 부하탈락시험(시운전) 중 원자로 자동정지</td></tr>
	<tr><th scope="row">시설</th><td>새울3호기</td></tr>
	<tr><th scope="row">고장계통</th><td>1차</td></tr>
	<tr><th scope="row">원자로출력</th><td>30&nbsp;%</td></tr>
	<!-- 연구용 원자로는 미출력 -->
	<tr><th scope="row">발전기출력</th><td>80&nbsp;MWe</td></tr>
	<tr><th scope="row">고장원인</th><td>인적 오류</td></tr>
	<tr>
		<th scope="row">관련문서</th>
		<td>
			<!-- 조사보고서(한) -  여러개 -->
			<a href="JavaScript:f_downloadEventFile('1033', '1','21');" title="새울3호기 사건(2026.8.11) 조사보고서.pdf"> <img src="/images/content/file_pdf.png"  alt="새울3호기 사건(2026.8.11) 조사보고서.pdf" ></a>
		</td>
	</tr>
	<tr>
		<th scope="row">사건요약</th>
		<td><div tabindex="0" style="white-space:pre-line;" >
2026년 8월 11일(화) 20시 56분, (요약 본문 줄임)
		</div></td>
	</tr>
</tbody>
</table>
<h2 class="depth2">사건 등급평가</h2>
<table class="pop_table_list">
<caption>안건번호, 개최일시, 확정등급, 안건파일을 제공합니다.</caption>
<colgroup><col style="width:12%" /><col style="width:20%" /><col style="width:12%" /><col style="*" /></colgroup>
<thead>
	<tr>
		<th scope="col">안건번호</th>
		<th scope="col">개최일시</th>
		<th scope="col">확정등급</th>
		<th scope="col">안건파일</th>
	</tr>
</thead>
<tbody>
	<tr>
		<td>126-1</td>
		<td>2026-12-03</td>
		<td>1 </td>
		<td>
			<!-- // 사고고장등급안건파일  (한) (단일파일) -->
			<a href="JavaScript:f_downloadGradeAgendaFile( '126', '1', '11');" title="붙임 2. 제2026-2회_의결안건-01_OPIS_통합.pdf">붙임 2. 제2026-2회_의결안건-01_OPIS_통합.pdf</a>
		</td>
	</tr>
</tbody>
</table>
</div></div></form></body></html>"""

DETAIL_PAGE = DETAIL_URL.format(seqn="1033")


def test_parse_list_reads_search_rows_with_grade() -> None:
    items = parse_list(LIST)
    assert [(e.external_id, e.grade) for e in items] == [("1036", "평가예정"), ("1034", "0"), ("1033", "1"), ("1027", "-")]
    assert [e.cause for e in items] == ["조사중", "계측 결함", "인적 오류", "기타"]  # 원인 칸 = 고장원인(OPIS 표기 그대로)
    e = items[1]
    assert (e.unit, e.occurred_on, e.title) == ("한울4호기", date(2026, 8, 19), "한울4호기 가압기 고압력에 의한 원자로 자동정지")
    assert items[0].unit == "한울1호기 외 3개 호기"  # 쪽 넘김 영역·검색 폼 링크는 행이 아니다
    assert parse_list(EMPTY) == []


def test_parse_detail_gives_index_row_in_existing_format() -> None:
    d = parse_detail(DETAIL_1033, DETAIL_PAGE, "1033")
    assert d.documents == (
        DocLink("investigation", "https://opis.kins.re.kr/common/EventFileDownLoad.do",
                (("eventSeqn", "1033"), ("seqn", "1"), ("reptDivCd", "21"))),
        DocLink("grade", "https://opis.kins.re.kr/common/GradeAgendaFileDownLoad.do",
                (("agendaSeqn", "1"), ("seqn", "126"), ("langDivCd", "11"))),
    )
    # 등급 "1 " → "1 등급", 안건번호 "126-1" + 안건 파일 이름의 "제2026-2회" → 기존 표기 "126-1 (제2026-2차)". 안전문화 열은 빈 칸
    assert index_row(d, "2026-08-11_새울3호기", "인적 오류") == [
        "2026-08-11", "20:56", "새울3호기", "새울3호기 80% 부하탈락시험(시운전) 중 원자로 자동정지", "1 등급", "",
        "126-1 (제2026-2차)", "1033", "2026-08-11_새울3호기",
        "2026-08-11_새울3호기_조사보고서.pdf;2026-08-11_새울3호기_등급평가.pdf", "인적 오류",
    ]


def test_parse_detail_without_grade_evaluation_has_no_grade_document() -> None:
    """등급평가 전(표에 자료 행이 없음): 등급·안건번호·등급평가 첨부가 없다 → collect가 '첨부 없음'으로 다음 실행에 미룬다."""
    start = DETAIL_1033.index("<tbody>", DETAIL_1033.index("사건 등급평가"))
    html = DETAIL_1033[:start] + "<tbody></tbody></table></div></div></form></body></html>"
    d = parse_detail(html, DETAIL_PAGE, "1033")
    assert (d.grade, d.agenda_no) == (None, None)
    assert [x.kind for x in d.documents] == ["investigation"]


def test_parse_detail_missing_fields_is_structure_error() -> None:
    with pytest.raises(SourceError, match="구조 변경"):
        parse_detail('<table><tr><th scope="row">사건제목</th><td>x</td></tr></table>', DETAIL_PAGE, "1")


def _source(handler) -> tuple[OpisSource, list[float]]:
    slept: list[float] = []
    client = httpx.Client(transport=httpx.MockTransport(handler))
    return OpisSource(client=client, sleep=slept.append, clock=lambda: 0.0), slept


def test_list_events_posts_search_form_and_pages_until_no_new_rows() -> None:
    forms: list[dict[str, list[str]]] = []
    pages = {"1": LIST, "2": LIST_PAGE2, "3": LIST_PAGE2}  # 마지막 쪽 뒤는 같은 행이 다시 나와도 멈춘다

    def handler(req: httpx.Request) -> httpx.Response:
        assert (req.method, str(req.url)) == ("POST", LIST_URL)
        form = parse_qs(req.content.decode())
        forms.append(form)
        return httpx.Response(200, text=pages[form["currentPage"][0]])

    slept: list[float] = []
    src = OpisSource(client=httpx.Client(transport=httpx.MockTransport(handler)), sleep=slept.append,
                     clock=lambda: 0.0, today=lambda: date(2026, 12, 16))
    items = src.list_events(date(2021, 1, 1))
    assert [f["currentPage"] for f in forms] == [["1"], ["2"], ["3"]]
    assert {k: v for k, v in forms[0].items() if k != "currentPage"} == {
        "searchYN": ["Y"], "searchStartEventDateFull": ["20210101"], "searchEndEventDateFull": ["20261216"]}
    assert [e.external_id for e in items] == ["1036", "1034", "1033", "1027", "1024"]  # 2020년 행은 빠진다
    assert len(slept) == 2  # 요청 간 간격


def test_list_events_stops_on_empty_page() -> None:
    src, _ = _source(lambda req: httpx.Response(200, text=LIST if b"currentPage=1" in req.content else EMPTY))
    assert [e.external_id for e in src.list_events(date(2021, 1, 1))] == ["1036", "1034", "1033", "1027"]


def test_list_without_event_rows_is_structure_error() -> None:
    src, _ = _source(lambda req: httpx.Response(200, text="<html><body>점검 중입니다</body></html>"))
    with pytest.raises(SourceError, match="구조 변경"):
        src.list_events(date(2021, 1, 1))


def test_detail_get_and_downloads_post_like_the_site_form() -> None:
    calls: list[tuple[str, str, dict[str, list[str]]]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append((req.method, str(req.url), parse_qs(req.content.decode())))
        if req.method == "GET":
            return httpx.Response(200, text=DETAIL_1033)
        return httpx.Response(200, content=b"%PDF-1.7 ...")

    src, slept = _source(handler)
    d = src.fetch_detail(ListedEvent("1033"))
    assert [src.download(link) for link in d.documents] == [b"%PDF-1.7 ..."] * 2
    assert calls == [
        ("GET", "https://opis.kins.re.kr/accident/AccidentFailPresentDetailPop.do?eventSeqn=1033", {}),
        ("POST", "https://opis.kins.re.kr/common/EventFileDownLoad.do", {"eventSeqn": ["1033"], "seqn": ["1"], "reptDivCd": ["21"]}),
        ("POST", "https://opis.kins.re.kr/common/GradeAgendaFileDownLoad.do", {"agendaSeqn": ["1"], "seqn": ["126"], "langDivCd": ["11"]}),
    ]
    assert len(slept) == 2 and all(s > 0 for s in slept)  # 요청 간 간격


def test_request_retries_5xx_and_transport_errors_then_succeeds() -> None:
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


def test_request_gives_up_after_attempts_and_rejects_non_pdf() -> None:
    src, _ = _source(lambda req: httpx.Response(500))
    with pytest.raises(SourceError, match=f"{ATTEMPTS}회"):
        src.list_events(date(2021, 1, 1))

    src, _ = _source(lambda req: httpx.Response(200, text="<html>로그인</html>"))
    with pytest.raises(SourceError, match="PDF가 아님"):
        src.download(DocLink("grade", "https://opis.example/f", (("seqn", "1"),)))
