"""OPIS(opis.kins.re.kr) 어댑터: 목록·상세 HTML 해석과 HTTP 요청 (04_TRD 6절 ①, 6-2).

- 요청: HTTP/1.1 고정(`--http1.1`과 같음), 요청 간 최소 1.5초, 실패 시 최대 4회 시도(지수 백오프). 서버 응답이 느려 제한 시간은 60초.
- 해석: 표준 라이브러리 html.parser만 쓴다. 아래 구조는 2026-12-15 실제 사이트에서 확인했다(테스트 픽스처가 같은 모양).
  - 목록 = "사고·고장 검색"(`LIST_URL`, 2026-12-16 확인). 0등급 사건도 나온다(옛 "1등급이상사건 목록"에는 없었다).
    POST 폼 `searchYN=Y`·`searchStartEventDateFull`·`searchEndEventDateFull`(YYYYMMDD)·`currentPage`(1부터, 한 쪽 10건, 최신 먼저).
    기간은 since~오늘, 새 eventSeqn이 없는 쪽이 나오면 멈춘다(마지막 쪽 뒤). 행 = td 11개
    (순번·시설·일자 "YYYY-MM-DD HH:MM"·원전상태·사건제목 `<a onclick="f_goDetailPop('1034')">`·원자로출력·발전기출력·계통·원인·정지유형·등급).
    등급은 "0"·"1"·"2"·"-"(등급 비대상)·"평가예정"이고, 평가예정 행은 제목 앞에 "(조사중)"이 붙는다 → 등급을 그대로 넘기고 collect가 거른다.
    원인(고장원인)은 "인적 오류"·"기계 결함"·"전기 결함"·"계측 결함"·"외부 영향"·"기타"(평가예정 행은 "조사중") → 그대로 넘겨 index.csv `고장원인`에 쓴다.
  - 상세 = `DETAIL_URL`(GET). 행마다 th→td 라벨(사건발생(발견)일자·사건제목·시설·관련문서 …), 그 아래 "사건 등급평가" 표
    (열 머리글 안건번호·개최일시·확정등급·안건파일). 안전문화 결여 등급상향 여부는 쪽에 없다(등급평가 PDF에만 있음).
  - 첨부 = 사이트 스크립트(f_fileDownload)와 같은 form POST.
    조사보고서 `f_downloadEventFile(eventSeqn, seqn, reptDivCd)` → `/common/EventFileDownLoad.do`,
    등급평가 `f_downloadGradeAgendaFile(seqn, agendaSeqn, langDivCd)` → `/common/GradeAgendaFileDownLoad.do`.
- 주소는 `OPIS_LIST_URL`·`OPIS_DETAIL_URL`(`{seqn}` 자리표시)로 바꿀 수 있다.
"""
from __future__ import annotations

import re
import time
from dataclasses import dataclass, field
from datetime import date
from html.parser import HTMLParser
from typing import Callable
from urllib.parse import urljoin

import httpx

from .collect import DocLink, EventDetail, ListedEvent, SourceError

LIST_URL = "https://opis.kins.re.kr/accident/SearchAccidentFailPresent.do"
DETAIL_URL = "https://opis.kins.re.kr/accident/AccidentFailPresentDetailPop.do?eventSeqn={seqn}"
EVENT_FILE_PATH = "/common/EventFileDownLoad.do"
GRADE_FILE_PATH = "/common/GradeAgendaFileDownLoad.do"

USER_AGENT = "opis-edu-collector/1.0"
MIN_INTERVAL = 1.5  # 초, 요청 간 간격 (TRD 6-2: 1~2초)
ATTEMPTS = 4  # 첫 시도 + 재시도 3회 (TRD 6-2: 재시도 3~4회)
BACKOFF = 2.0  # 2·4·8초
TIMEOUT = 60.0
MAX_PAGES = 100  # 2021년~ 약 6쪽, 10년치 10쪽(2026-12). 쪽 넘김이 끝나지 않을 때의 안전장치

_DATE = re.compile(r"(\d{4})-(\d{1,2})-(\d{1,2})")
_TIME = re.compile(r"(?<!\d)(\d{1,2}):(\d{2})(?!\d)")
_ARGS = r"\(\s*'(\d+)'\s*,\s*'(\d+)'\s*,\s*'(\d+)'\s*\)"
_GO_DETAIL = re.compile(r"f_goDetailPop\(\s*'(\d+)'\s*\)", re.I)
_EVENT_FILE = re.compile(r"f_downloadEventFile\s*" + _ARGS, re.I)
_GRADE_FILE = re.compile(r"f_downloadGradeAgendaFile\s*" + _ARGS, re.I)
_ROUND = re.compile(r"제\s*(\d{4})\s*-\s*(\d+)\s*[회차]")


# ---------------------------------------------------------------- HTML 해석


@dataclass
class _Anchor:
    href: str
    title: str
    onclick: str = ""


@dataclass
class _Row:
    cells: list[tuple[str, str]] = field(default_factory=list)  # (th|td, 글자)
    anchors: list[_Anchor] = field(default_factory=list)


class _Parser(HTMLParser):
    """표 행 → 칸 글자와 링크. 닫지 않은 `<td>`는 다음 칸·행이 시작될 때 닫는다."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.rows: list[_Row] = []
        self._row: _Row | None = None
        self._cell: tuple[str, list[str]] | None = None
        self._skip = 0

    def _close_cell(self) -> None:
        if self._cell is not None and self._row is not None:
            self._row.cells.append((self._cell[0], _clean(" ".join(self._cell[1]))))
        self._cell = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in ("script", "style"):
            self._skip += 1
        elif tag == "tr":
            self._close_cell()
            self._row = _Row()
            self.rows.append(self._row)
        elif tag in ("th", "td"):
            self._close_cell()
            self._cell = (tag, [])
        elif tag == "a" and self._row is not None:
            a = {k: v or "" for k, v in attrs}
            self._row.anchors.append(_Anchor(a.get("href", ""), a.get("title", ""), a.get("onclick", "")))

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style"):
            self._skip = max(0, self._skip - 1)
        elif tag in ("th", "td"):
            self._close_cell()
        elif tag in ("tr", "table"):
            self._close_cell()
            self._row = None

    def handle_data(self, data: str) -> None:
        if not self._skip and self._cell is not None:
            self._cell[1].append(data)


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _rows(html: str) -> list[_Row]:
    p = _Parser()
    p.feed(html)
    p.close()
    return p.rows


def _date(text: str) -> date | None:
    m = _DATE.search(text or "")
    if not m:
        return None
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


def parse_list(html: str) -> list[ListedEvent]:
    """검색 결과 한 쪽 → 사건 행(쪽에 나온 순서, eventSeqn 중복 제거). 상세 링크가 없는 행은 `external_id=""`."""
    out: list[ListedEvent] = []
    seen: set[str] = set()
    for row in _rows(html):
        tds = [text for tag, text in row.cells if tag == "td"]
        if len(tds) != 11 or len(row.cells) != 11:
            continue
        day = _date(tds[2])
        if day is None:
            continue
        seqn = next((m.group(1) for a in row.anchors if (m := _GO_DETAIL.search(a.onclick or a.href))), "")
        if seqn:
            if seqn in seen:
                continue
            seen.add(seqn)
        out.append(ListedEvent(external_id=seqn, title=tds[4], occurred_on=day, unit=tds[1], grade=tds[10], cause=tds[8]))
    return out


def _labels(rows: list[_Row]) -> dict[str, tuple[str, _Row]]:
    """같은 행의 th→td 쌍. 라벨은 공백을 지운다. 같은 라벨은 처음 것."""
    out: dict[str, tuple[str, _Row]] = {}
    for row in rows:
        for (tag, text), (nxt_tag, nxt) in zip(row.cells, row.cells[1:]):
            if (tag, nxt_tag) == ("th", "td"):
                out.setdefault(re.sub(r"\s+", "", text), (nxt, row))
    return out


def _grade_row(rows: list[_Row]) -> tuple[dict[str, str], _Row] | None:
    """"사건 등급평가" 표: 열 머리글(안건번호·확정등급 …) 행 바로 다음 자료 행."""
    for head, body in zip(rows, rows[1:]):
        names = [re.sub(r"\s+", "", text) for tag, text in head.cells if tag == "th"]
        if "안건번호" in names and "확정등급" in names and len(body.cells) == len(names):
            return dict(zip(names, (text for _, text in body.cells))), body
    return None


def _doc(row: _Row | None, pattern: re.Pattern[str], prefer: str = "") -> tuple[re.Match[str], str] | None:
    hits = [(m, a.title) for a in (row.anchors if row else []) if (m := pattern.search(a.href))]
    return next((h for h in hits if prefer and prefer in h[1]), hits[0] if hits else None)


def parse_detail(html: str, page_url: str, external_id: str) -> EventDetail:
    """상세 쪽 → 사건 메타 + 첨부 링크. 필수 값(발생일·호기·사건명)이 없으면 SourceError(구조 변경 의심)."""
    rows = _rows(html)
    labels = _labels(rows)

    def value(key: str) -> str:
        return next((v for label, (v, _) in labels.items() if key in label), "")

    when = value("사건발생")
    occurred = _date(when)
    unit = value("시설")
    title = value("사건제목")
    if not (occurred and unit and title):
        missing = [n for n, v in (("발생일", occurred), ("호기", unit), ("사건명", title)) if not v]
        raise SourceError(f"eventSeqn={external_id}: 상세에서 {', '.join(missing)}을(를) 찾지 못함 (사이트 구조 변경 의심)")
    t = _TIME.search(when)

    docs: list[DocLink] = []
    doc_row = next((row for label, (_, row) in labels.items() if "관련문서" in label), None)
    inv = _doc(doc_row, _EVENT_FILE, prefer="조사보고서")
    if inv:
        m, _ = inv
        docs.append(DocLink("investigation", urljoin(page_url, EVENT_FILE_PATH),
                            (("eventSeqn", m.group(1)), ("seqn", m.group(2)), ("reptDivCd", m.group(3)))))
    graded = _grade_row(rows)
    grade = agenda = None
    if graded:
        cols, row = graded
        grade = cols["확정등급"] or None
        agenda = cols["안건번호"] or None
        file = _doc(row, _GRADE_FILE)
        if file:
            m, file_title = file
            docs.append(DocLink("grade", urljoin(page_url, GRADE_FILE_PATH),
                                (("agendaSeqn", m.group(2)), ("seqn", m.group(1)), ("langDivCd", m.group(3)))))
            # index.csv 표기 "125-1 (제2026-1차)": 차수는 쪽에 없고 안건 파일 이름("…제2026-2회_의결안건…")에만 있다
            r = _ROUND.search(file_title)
            if agenda and r:
                agenda = f"{agenda} (제{r.group(1)}-{r.group(2)}차)"
    return EventDetail(
        external_id=external_id,
        occurred_on=occurred,
        occurred_time=f"{int(t.group(1)):02d}:{t.group(2)}" if t else None,
        unit=unit,
        title=title,
        grade=grade,
        safety_culture_upgrade=None,  # 쪽에 없음 → index.csv에 빈 칸 + 경고, 등급평가 PDF를 보고 사람이 채운다
        agenda_no=agenda,
        documents=tuple(docs),
    )


# ---------------------------------------------------------------- HTTP


class OpisSource:
    """EventSource 구현. `list_url`은 사고·고장 검색(POST, 쪽 나눔), `detail_url`은 `{seqn}` 자리표시가 든 상세 주소."""

    id = "opis"

    def __init__(
        self,
        list_url: str = LIST_URL,
        detail_url: str = DETAIL_URL,
        *,
        client: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        today: Callable[[], date] = date.today,
    ) -> None:
        if "{seqn}" not in detail_url:
            raise ValueError("상세 주소에 {seqn} 자리표시가 필요합니다")
        self.list_url = list_url
        self.detail_url = detail_url
        self._client = client or httpx.Client(
            http1=True, http2=False, timeout=TIMEOUT, follow_redirects=True, headers={"User-Agent": USER_AGENT}
        )
        self._sleep = sleep
        self._clock = clock
        self._today = today
        self._last: float | None = None

    def _request(self, url: str, data: dict[str, str] | None = None) -> httpx.Response:
        error = ""
        for attempt in range(ATTEMPTS):
            if attempt:
                self._sleep(BACKOFF * 2 ** (attempt - 1))
            if self._last is not None:
                wait = MIN_INTERVAL - (self._clock() - self._last)
                if wait > 0:
                    self._sleep(wait)
            try:
                r = self._client.get(url) if data is None else self._client.post(url, data=data)
            except httpx.TransportError as e:  # 연결·시간 초과
                error = f"{type(e).__name__}: {e}"
                continue
            finally:
                self._last = self._clock()
            if r.status_code == 429 or r.status_code >= 500:
                error = f"HTTP {r.status_code}"
                continue
            if r.status_code >= 400:
                raise SourceError(f"{url}: HTTP {r.status_code}")
            return r
        raise SourceError(f"{url}: {ATTEMPTS}회 시도 실패 ({error})")

    def list_events(self, since: date) -> list[ListedEvent]:
        """since~오늘 기간으로 검색해 쪽을 넘기며 모은다. 새 eventSeqn이 없는 쪽에서 멈춘다(상한 MAX_PAGES).
        상세 요청 전에 발생일로 한 번 더 걸러 옛 사건은 건드리지 않는다."""
        form = {
            "searchYN": "Y",
            "searchStartEventDateFull": since.strftime("%Y%m%d"),
            "searchEndEventDateFull": self._today().strftime("%Y%m%d"),
        }
        items: list[ListedEvent] = []
        seen: set[str] = set()
        for page in range(1, MAX_PAGES + 1):
            rows = parse_list(self._request(self.list_url, {**form, "currentPage": str(page)}).text)
            new = [e for e in rows if e.external_id and e.external_id not in seen]
            if page == 1 and not rows:
                raise SourceError(f"{self.list_url}: 목록에서 사건 행을 찾지 못함 (사이트 구조 변경 의심)")
            if not new:
                break
            seen.update(e.external_id for e in new)
            items.extend(e for e in rows if not e.external_id or e in new)
        else:
            raise SourceError(f"{self.list_url}: {MAX_PAGES}쪽을 넘어도 끝나지 않음 (쪽 넘김 구조 변경 의심)")
        return [e for e in items if e.occurred_on is None or e.occurred_on >= since]

    def fetch_detail(self, ref: ListedEvent) -> EventDetail:
        url = self.detail_url.format(seqn=ref.external_id)
        return parse_detail(self._request(url).text, url, ref.external_id)

    def download(self, link: DocLink) -> bytes:
        data = self._request(link.url, dict(link.params) or None).content
        if not data.startswith(b"%PDF"):
            raise SourceError(f"{link.url} {dict(link.params)}: PDF가 아님 (앞 {data[:16]!r})")
        return data
