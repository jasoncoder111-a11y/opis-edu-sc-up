"""OPIS 어댑터: 실제 사이트 마크업을 줄여 옮긴 작은 HTML로 해석·요청을 오프라인 검사 (실제 사이트 요청 없음).

픽스처는 2026-12-15에 확인한 실제 쪽(1등급이상사건 목록, 사건 상세 팝업)에서 행 몇 개와 표 2개만 남긴 것이다.
닫지 않은 첫 `<td>`, `&nbsp;`, `javaScript:` 링크, 링크 없는 연구로 행을 그대로 두었다.
"""
from __future__ import annotations

from datetime import date
from urllib.parse import parse_qs

import httpx
import pytest

from pipeline.collect import DocLink, SourceError, index_row
from pipeline.opis import ATTEMPTS, DETAIL_URL, LIST_URL, OpisSource, parse_detail, parse_list


def _list_row(unit: str, when: str, title: str, seqn: str | None) -> str:
    link = f"""<a href="javaScript:f_goDetailPop('{seqn}')" title="팝업창 열림">
															{title}
														</a>""" if seqn else title
    return f"""<tr>
											<td>{unit}
											<td> {when[:10]}&nbsp; {when[11:]}</td>
											<td class="txt_l">
														{link}
											</td>
										</tr>"""


def _list_table(caption: str, rows: str) -> str:
    return f"""<section><h3 class="sub_title_h3">{caption}</h3></section>
<div class="board_contents3">
<table id="tableDesign_v2" class="table_type01 table_type01_sm table_type_sm mar_b30">
	<caption><strong>{caption}</strong><details><summary>해당호기, 발생일시, 사건제목으로 나누어 안내합니다.</summary></details></caption>
	<colgroup><col><col><col></colgroup>
	<thead><tr>
		<th scope="col" style="width:15%">해당호기</th>
		<th scope="col" style="width:15%">발생일시</th>
		<th scope="col" style="width:70%">사건제목</th>
	</tr></thead>
	<tbody>{rows}</tbody>
</table></div>"""


LIST = f"""<html><head><script>
function f_goDetailPop(eventSeqn){{ callPopup("/accident/AccidentFailPresentDetailPop.do", "pop", {{eventSeqn : eventSeqn}}); }}
</script></head><body>
<ul><li><a href="#" onclick="f_goPage('/classification/YearGradPresent.do');"><span>연도별 현황</span></a></li></ul>
{_list_table("2등급 사건", _list_row("고리1호기", "2012-02-09 20:34",
    "계획예방정비 중 소외전원상실 및 비상디젤발전기 기동실패에 의한 교류전원 완전상실", "832"))}
<p>&nbsp;</p>
{_list_table("1등급 사건 (연구로 포함)", "".join([
    _list_row("하나로외시설", "2006-10-23 03:30", "하나로 조사재시험시설의 공기조화계통 필터뱅크 누설성능시험중 화재 발생", None),
    _list_row("월성2호기", "2025-09-19 12:03", "월성2호기 감속재정화계통 필터 상부 덮개를 통한 중수누설", "1029"),
    _list_row("하나로", "2026-03-12 09:32", "원자로보호계통 작동에 의한 하나로 원자로 자동정지", None),
    _list_row("월성4호기", "2026-07-01 14:26", "월성4호기 냉각재정화계통 중수화계통 파열판을 통한 중수 누설", "1032"),
    _list_row("새울3호기", "2026-08-11 20:56", "새울3호기 80% 부하탈락시험(시운전) 중 원자로 자동정지", "1033"),
]))}
</body></html>"""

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


def test_parse_list_reads_both_tables_and_keeps_linkless_rows() -> None:
    items = parse_list(LIST)
    assert [e.external_id for e in items] == ["832", "", "1029", "", "1032", "1033"]
    last = items[-1]
    assert (last.unit, last.occurred_on) == ("새울3호기", date(2026, 8, 11))  # 닫지 않은 <td>, &nbsp;
    assert last.title == "새울3호기 80% 부하탈락시험(시운전) 중 원자로 자동정지"
    hanaro = items[3]
    assert (hanaro.unit, hanaro.occurred_on, hanaro.title) == ("하나로", date(2026, 3, 12), "원자로보호계통 작동에 의한 하나로 원자로 자동정지")


def test_parse_detail_gives_index_row_in_existing_format() -> None:
    d = parse_detail(DETAIL_1033, DETAIL_PAGE, "1033")
    assert d.documents == (
        DocLink("investigation", "https://opis.kins.re.kr/common/EventFileDownLoad.do",
                (("eventSeqn", "1033"), ("seqn", "1"), ("reptDivCd", "21"))),
        DocLink("grade", "https://opis.kins.re.kr/common/GradeAgendaFileDownLoad.do",
                (("agendaSeqn", "1"), ("seqn", "126"), ("langDivCd", "11"))),
    )
    # 등급 "1 " → "1 등급", 안건번호 "126-1" + 안건 파일 이름의 "제2026-2회" → 기존 표기 "126-1 (제2026-2차)". 안전문화 열은 빈 칸
    assert index_row(d, "2026-08-11_새울3호기") == [
        "2026-08-11", "20:56", "새울3호기", "새울3호기 80% 부하탈락시험(시운전) 중 원자로 자동정지", "1 등급", "",
        "126-1 (제2026-2차)", "1033", "2026-08-11_새울3호기",
        "2026-08-11_새울3호기_조사보고서.pdf;2026-08-11_새울3호기_등급평가.pdf",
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


def test_list_events_filters_by_row_date_before_any_detail_request() -> None:
    seen: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(str(req.url))
        return httpx.Response(200, text=LIST)

    src, _ = _source(handler)
    items = src.list_events(date(2021, 1, 1))
    assert seen == [LIST_URL]  # 한 쪽, 쪽 나눔 없음
    assert [e.external_id for e in items] == ["1029", "", "1032", "1033"]  # 2012·2006년 행은 빠진다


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
    d = src.fetch_detail(parse_list(LIST)[-1])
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
