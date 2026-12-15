"""OPIS(opis.kins.re.kr) 어댑터: 목록·상세 HTML 해석과 HTTP 요청 (04_TRD 6절 ①, 6-2).

- 요청: HTTP/1.1 고정(`--http1.1`과 같음), 요청 간 최소 1.5초, 실패 시 최대 4회 시도(지수 백오프). 서버 응답이 느려 제한 시간은 60초.
- 해석: 표준 라이브러리 html.parser만 쓴다. 사이트 구조는 저장소에 원본 HTML이 없어 **추정**이다
  (02_브레인스토밍 0절: 국내 사건등급 목록 → 상세의 [사고고장정보] 조사보고서 + [사건등급평가] 의결안건).
  - 목록: `eventSeqn` 값이 든 링크(href·onclick) = 사건 1건. 같은 표 행의 날짜(YYYY-MM-DD / YYYY.MM.DD)를 함께 읽는다.
  - 상세: th→td(dt→dd) 라벨·값 쌍에서 발생일·시각·호기·사건명·등급·안전문화·안건번호를 찾는다.
  - 첨부: 링크 글자 또는 바로 앞 제목(사고고장 / 사건등급평가)으로 조사보고서·등급평가를 가른다.
- 목록 주소는 코드에 박지 않는다(`OPIS_LIST_URL`, `{page}` 자리표시). 사이트 주소가 바뀌어도 코드 수정 없이 맞춘다.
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
from .schemas import DocKind

USER_AGENT = "opis-edu-collector/1.0"
MIN_INTERVAL = 1.5  # 초, 요청 간 간격 (TRD 6-2: 1~2초)
ATTEMPTS = 4  # 첫 시도 + 재시도 3회 (TRD 6-2: 재시도 3~4회)
BACKOFF = 2.0  # 2·4·8초
TIMEOUT = 60.0

_SEQN = re.compile(r"eventSeqn\W{0,6}(\d+)", re.I)
_DATE = re.compile(r"(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})")
_TIME = re.compile(r"(?<!\d)(\d{1,2}):(\d{2})(?!\d)")
_ATTACH = re.compile(r"\.pdf|down|file|atch|attach", re.I)


# ---------------------------------------------------------------- HTML 해석


@dataclass
class _Anchor:
    href: str
    onclick: str
    text: str = ""
    context: str = ""  # 링크 앞 글자(가장 가까운 제목 판단용)
    row: int | None = None


@dataclass
class _Page:
    anchors: list[_Anchor] = field(default_factory=list)
    cells: list[tuple[str, str]] = field(default_factory=list)  # (th|td|dt|dd, 글자)
    rows: list[str] = field(default_factory=list)  # 표 행별 글자
    text: list[str] = field(default_factory=list)


class _Parser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.page = _Page()
        self._a: _Anchor | None = None
        self._cell: tuple[str, list[str]] | None = None
        self._row: list[str] | None = None
        self._skip = 0

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        a = {k: v or "" for k, v in attrs}
        if tag in ("script", "style"):
            self._skip += 1
        elif tag == "tr":
            self._row = []
            self.page.rows.append("")
        elif tag in ("th", "td", "dt", "dd"):
            self._cell = (tag, [])
        elif tag == "a":
            ctx = " ".join(self.page.text)[-200:]
            row = len(self.page.rows) - 1 if self._row is not None else None
            self._a = _Anchor(a.get("href", ""), a.get("onclick", ""), context=ctx, row=row)

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style"):
            self._skip = max(0, self._skip - 1)
        elif tag == "tr" and self._row is not None:
            self.page.rows[-1] = _clean(" ".join(self._row))
            self._row = None
        elif tag in ("th", "td", "dt", "dd") and self._cell is not None:
            self.page.cells.append((self._cell[0], _clean(" ".join(self._cell[1]))))
            self._cell = None
        elif tag == "a" and self._a is not None:
            self._a.text = _clean(self._a.text)
            self.page.anchors.append(self._a)
            self._a = None

    def handle_data(self, data: str) -> None:
        if self._skip or not data.strip():
            return
        self.page.text.append(data.strip())
        if self._row is not None:
            self._row.append(data)
        if self._cell is not None:
            self._cell[1].append(data)
        if self._a is not None:
            self._a.text += " " + data


def _clean(s: str) -> str:
    return re.sub(r"\s+", " ", s).strip()


def _parse(html: str) -> _Page:
    p = _Parser()
    p.feed(html)
    p.close()
    return p.page


def _date(text: str) -> date | None:
    m = _DATE.search(text or "")
    if not m:
        return None
    try:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    except ValueError:
        return None


def _yes(value: str) -> bool:
    """'예'·'해당'·'상향' 등은 참. '해당없음'·'상향 없음'처럼 부정이 붙으면 거짓."""
    v = re.sub(r"\s+", "", value)
    return not re.search(r"없|아님|아니|미해당|비해당", v) and bool(re.match(r"예|Y|O|해당|있음|상향", v, re.I))


def parse_list(html: str, page_url: str) -> list[ListedEvent]:
    """목록 쪽 → 사건 목록(eventSeqn 순서대로, 중복 제거)."""
    page = _parse(html)
    out: dict[str, ListedEvent] = {}
    for a in page.anchors:
        m = _SEQN.search(a.href) or _SEQN.search(a.onclick)
        if not m or m.group(1) in out:
            continue
        row = page.rows[a.row] if a.row is not None and a.row < len(page.rows) else a.text
        real_href = a.href and not a.href.lower().startswith(("javascript:", "#"))
        out[m.group(1)] = ListedEvent(
            external_id=m.group(1),
            title=a.text,
            occurred_on=_date(row),
            detail_url=urljoin(page_url, a.href) if real_href else None,
        )
    return list(out.values())


def _labels(page: _Page) -> dict[str, str]:
    """th→td, dt→dd 쌍. 라벨은 공백을 지운다. 같은 라벨은 처음 것."""
    out: dict[str, str] = {}
    cells = page.cells
    for i, (tag, text) in enumerate(cells[:-1]):
        nxt_tag, nxt = cells[i + 1]
        if (tag, nxt_tag) in (("th", "td"), ("dt", "dd")):
            out.setdefault(re.sub(r"\s+", "", text), nxt)
    return out


def _pick(labels: dict[str, str], *keys: str, avoid: tuple[str, ...] = ()) -> str | None:
    for k in keys:
        for label, value in labels.items():
            if k in label and not any(x in label for x in avoid):
                return value
    return None


def _doc_kind(a: _Anchor) -> DocKind | None:
    for text in (a.text, a.context):
        # 가장 뒤에 나온 낱말이 가장 가까운 제목이다
        hits = [(text.rfind(w), k) for w, k in (
            ("조사보고서", "investigation"), ("사고고장", "investigation"),
            ("등급평가", "grade"), ("의결", "grade"),
        ) if w in text]
        if hits:
            return max(hits)[1]  # type: ignore[return-value]
    return None


def parse_detail(html: str, page_url: str, external_id: str) -> EventDetail:
    """상세 쪽 → 사건 메타 + 첨부 링크. 필수 값(발생일·호기·사건명)이 없으면 SourceError(구조 변경 의심)."""
    page = _parse(html)
    labels = _labels(page)
    when = _pick(labels, "발생일", "발생일시", "일자") or ""
    occurred = _date(when)
    unit = _pick(labels, "호기", "발전소", "원전", "시설")
    title = _pick(labels, "사건명", "건명", "제목")
    if not (occurred and unit and title):
        missing = [n for n, v in (("발생일", occurred), ("호기", unit), ("사건명", title)) if not v]
        raise SourceError(f"eventSeqn={external_id}: 상세에서 {', '.join(missing)}을(를) 찾지 못함 (사이트 구조 변경 의심)")
    t = _TIME.search(_pick(labels, "발생시각", "시각", "시간") or when)
    culture = _pick(labels, "안전문화")
    docs: list[DocLink] = []
    seen: set[DocKind] = set()
    for a in page.anchors:
        href = a.href
        if not href or href.lower().startswith(("javascript:", "#")) or not (_ATTACH.search(href) or _ATTACH.search(a.text)):
            continue
        kind = _doc_kind(a)
        if kind and kind not in seen:
            seen.add(kind)
            docs.append(DocLink(kind=kind, url=urljoin(page_url, href)))
    return EventDetail(
        external_id=external_id,
        occurred_on=occurred,
        occurred_time=f"{int(t.group(1)):02d}:{t.group(2)}" if t else None,
        unit=unit,
        title=title,
        grade=_pick(labels, "등급", avoid=("안전문화", "상향")),
        safety_culture_upgrade=None if culture is None else _yes(culture),
        agenda_no=_pick(labels, "안건번호", "안건"),
        documents=tuple(docs),
    )


# ---------------------------------------------------------------- HTTP


class OpisSource:
    """EventSource 구현. `list_url`은 `{page}` 자리표시가 든 목록 주소, `detail_url`은 `{seqn}` 자리표시(목록 링크가 javascript일 때만 사용)."""

    id = "opis"

    def __init__(
        self,
        list_url: str,
        detail_url: str | None = None,
        *,
        max_pages: int = 20,
        client: httpx.Client | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if "{page}" not in list_url:
            raise ValueError("목록 주소에 {page} 자리표시가 필요합니다")
        self.list_url = list_url
        self.detail_url = detail_url
        self.max_pages = max_pages
        self._client = client or httpx.Client(
            http1=True, http2=False, timeout=TIMEOUT, follow_redirects=True, headers={"User-Agent": USER_AGENT}
        )
        self._sleep = sleep
        self._clock = clock
        self._last: float | None = None

    def _get(self, url: str) -> httpx.Response:
        error = ""
        for attempt in range(ATTEMPTS):
            if attempt:
                self._sleep(BACKOFF * 2 ** (attempt - 1))
            if self._last is not None:
                wait = MIN_INTERVAL - (self._clock() - self._last)
                if wait > 0:
                    self._sleep(wait)
            try:
                r = self._client.get(url)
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
        """목록을 쪽 단위로 읽는다. 빈 쪽·앞 쪽과 같은 쪽·날짜가 모두 since 이전인 쪽에서 멈춘다."""
        out: dict[str, ListedEvent] = {}
        for n in range(1, self.max_pages + 1):
            url = self.list_url.format(page=n)
            items = parse_list(self._get(url).text, url)
            fresh = [e for e in items if e.external_id not in out]
            if not fresh:
                break
            for e in fresh:
                out[e.external_id] = e
            dates = [e.occurred_on for e in items]
            if all(d is not None and d < since for d in dates):
                break
        return list(out.values())

    def fetch_detail(self, ref: ListedEvent) -> EventDetail:
        url = ref.detail_url or (self.detail_url.format(seqn=ref.external_id) if self.detail_url else None)
        if not url:
            raise SourceError(f"eventSeqn={ref.external_id}: 상세 주소를 모름 (OPIS_DETAIL_URL 필요)")
        return parse_detail(self._get(url).text, url, ref.external_id)

    def download(self, link: DocLink) -> bytes:
        data = self._get(link.url).content
        if not data.startswith(b"%PDF"):
            raise SourceError(f"{link.url}: PDF가 아님 (앞 {data[:16]!r})")
        return data
