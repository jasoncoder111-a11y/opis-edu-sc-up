"""collect 유스케이스: 가짜 EventSource로 신규 감지·하나로 제외·기존 행 보존 (네트워크 없음)."""
from __future__ import annotations

import shutil
from datetime import date
from pathlib import Path

import pytest

from pipeline.collect import (
    DEFAULT_SINCE,
    DocLink,
    EventDetail,
    ListedEvent,
    SourceError,
    collect,
    folder_name,
    is_excluded,
    main,
    read_index,
)
from pipeline.config import INDEX_CSV

PDF = b"%PDF-1.7 fake"


def _detail(seqn: str, day: str, unit: str, title: str, docs: bool = True) -> EventDetail:
    links = (DocLink("investigation", f"u/{seqn}/i"), DocLink("grade", f"u/{seqn}/g")) if docs else ()
    return EventDetail(seqn, date.fromisoformat(day), "09:05", unit, title, "0등급", False, "130-1 (제2027-1차)", links)


class FakeSource:
    id = "fake"

    def __init__(self, listed: list[ListedEvent], details: dict[str, EventDetail], fail: set[str] = frozenset()) -> None:
        self.listed, self.details, self.fail = listed, details, fail
        self.fetched: list[str] = []
        self.downloaded: list[str] = []

    def list_events(self, since: date) -> list[ListedEvent]:
        return self.listed

    def fetch_detail(self, ref: ListedEvent) -> EventDetail:
        self.fetched.append(ref.external_id)
        return self.details[ref.external_id]

    def download(self, link: DocLink) -> bytes:
        if link.url in self.fail:
            raise SourceError(f"{link.url}: 4회 시도 실패")
        self.downloaded.append(link.url)
        return PDF


@pytest.fixture
def index(tmp_path: Path) -> Path:
    p = tmp_path / "index.csv"
    shutil.copy(INDEX_CSV, p)
    return p


def _existing() -> list[ListedEvent]:
    """기본 범위(2021년~) 목록에 나오는 기존 사건. --only로 받은 2017~2020 사건(12-16)은 기본 목록에 안 나온다."""
    rows = [ListedEvent(r["OPIS_eventSeqn"], r["사건명"], date.fromisoformat(r["사건발생일"])) for r in read_index(INDEX_CSV)]
    return [e for e in rows if e.occurred_on >= DEFAULT_SINCE]


def test_existing_rows_untouched_and_only_new_added(index: Path, tmp_path: Path) -> None:
    before = index.read_bytes()
    listed = [
        ListedEvent("2001", "한빛1호기 가상 사건", date(2026, 10, 1), cause="인적 오류"),
        ListedEvent("", "원자로 자동정지 가상 사건", date(2026, 9, 1), "하나로"),  # 목록에 링크 없는 연구로 행 → 제외
        ListedEvent("2003", "가상 사건", None),  # 상세에서 하나로로 드러남
        ListedEvent("800", "옛 사건", date(2019, 1, 1)),  # 범위 밖
        ListedEvent("2005", "(조사중) 가상 사건", date(2026, 11, 1), "고리2호기", "평가예정"),  # 등급평가 전
        ListedEvent("2006", "가상 소손 사건", date(2026, 10, 2), "고리2호기", "-"),  # 등급 비대상
        *_existing(),
    ]
    src = FakeSource(listed, {
        "2001": _detail("2001", "2026-10-01", "한빛 1호기", "한빛1호기 가상, 사건"),
        "2003": _detail("2003", "2026-08-01", "하나로", "연구로 가상 사건"),
    })
    res = collect(src, index, tmp_path / "reports")

    assert len(_existing()) >= 35 and res.known == len(_existing())
    assert src.fetched == ["2001", "2003"]  # 기존 사건은 상세도 안 읽음
    assert res.added == ["2026-10-01_한빛1호기"]
    assert res.excluded == [
        ("2026-09-01 하나로", "하나로"), ("eventSeqn=2003", "하나로"), ("eventSeqn=800", "2021-01-01 이전"),
        ("eventSeqn=2005", "등급 평가예정"), ("eventSeqn=2006", "등급 비대상"),
    ] and not res.errors

    after = index.read_bytes()
    head = before.split(b"\r\n", 1)[0]
    new_line = "2026-10-01,09:05,한빛1호기,한빛1호기 가상， 사건,0 등급,0,130-1 (제2027-1차),2001,2026-10-01_한빛1호기,2026-10-01_한빛1호기_조사보고서.pdf;2026-10-01_한빛1호기_등급평가.pdf,인적 오류"
    assert after == head + b"\r\n" + new_line.encode() + b"\r\n" + before.split(b"\r\n", 1)[1]
    folder = tmp_path / "reports" / "2026" / "2026-10-01_한빛1호기"
    assert sorted(p.name for p in folder.iterdir()) == [
        "2026-10-01_한빛1호기_등급평가.pdf", "2026-10-01_한빛1호기_조사보고서.pdf"]

    # 다시 돌리면 아무것도 받지 않는다 (멱등)
    again = FakeSource(listed, src.details)
    res2 = collect(again, index, tmp_path / "reports")
    assert res2.added == [] and again.fetched == ["2003"] and again.downloaded == []
    assert index.read_bytes() == after


def test_failed_download_or_missing_attachment_writes_nothing(index: Path, tmp_path: Path) -> None:
    before = index.read_bytes()
    src = FakeSource(
        [ListedEvent("2001"), ListedEvent("2004")],
        {"2001": _detail("2001", "2026-10-01", "고리2호기", "가"), "2004": _detail("2004", "2026-10-02", "고리3호기", "나", docs=False)},
        fail={"u/2001/g"},
    )
    res = collect(src, index, tmp_path / "reports")
    assert res.added == [] and len(res.errors) == 2
    assert "첨부 없음" in res.errors[1]
    assert index.read_bytes() == before
    assert not (tmp_path / "reports").exists()


def test_dry_run_lists_new_without_fetching(index: Path, tmp_path: Path) -> None:
    src = FakeSource([ListedEvent("2001", "가", date(2026, 1, 1)), *_existing()], {})
    res = collect(src, index, tmp_path / "reports", dry_run=True)
    assert res.pending == ["2001"] and src.fetched == []


def test_rules() -> None:
    assert is_excluded("하나로 원자로 가동 중 정지") and is_excluded("HANARO") and is_excluded("하 나 로")
    assert not is_excluded("한빛5호기 소내전원절체")
    d = _detail("2005", "2025-03-12", "신한울 2호기", "x")
    assert folder_name(d, set()) == "2025-03-12_신한울2호기"
    assert folder_name(d, {"2025-03-12_신한울2호기"}) == "2025-03-12_신한울2호기_2005"


def test_linkless_row_that_is_not_research_reactor_is_reported(index: Path, tmp_path: Path) -> None:
    src = FakeSource([ListedEvent("", "가상 사건", date(2026, 9, 1), "고리2호기")], {})
    res = collect(src, index, tmp_path / "reports")
    assert res.added == [] and res.excluded == [] and "상세 링크가 없음" in res.errors[0]


def test_cli_defaults_to_real_list_and_detail_urls(monkeypatch: pytest.MonkeyPatch, index: Path) -> None:
    """주소를 주지 않으면 opis.py의 기본 주소로 조립한다. 환경변수가 있으면 그쪽이 먼저."""
    import pipeline.opis

    made: list[tuple[str, str]] = []

    class Empty:
        def __init__(self, list_url: str, detail_url: str) -> None:
            made.append((list_url, detail_url))

        def list_events(self, since: date) -> list[ListedEvent]:
            return []

    monkeypatch.setattr(pipeline.opis, "OpisSource", Empty)
    monkeypatch.delenv("OPIS_LIST_URL", raising=False)
    monkeypatch.delenv("OPIS_DETAIL_URL", raising=False)
    assert main(["--index", str(index)]) == 0
    monkeypatch.setenv("OPIS_LIST_URL", "https://opis.example/list")
    assert main(["--index", str(index)]) == 0
    assert made == [(pipeline.opis.LIST_URL, pipeline.opis.DETAIL_URL), ("https://opis.example/list", pipeline.opis.DETAIL_URL)]
    with pytest.raises(SystemExit) as exit_info:
        main(["--index", str(index), "--detail-url", "https://opis.example/detail"])  # {seqn} 없음
    assert exit_info.value.code == 2


def test_unexpected_error_keeps_rows_for_saved_pdfs(index: Path, tmp_path: Path) -> None:
    """예상 밖 오류로 중간에 멈춰도, 이미 PDF를 저장한 사건의 행은 index.csv에 남는다 (행 없는 폴더를 남기지 않는다)."""

    class Boom(FakeSource):
        def download(self, link: DocLink) -> bytes:
            if link.url.startswith("u/2002/"):
                raise RuntimeError("예상 밖")
            return super().download(link)

    src = Boom([ListedEvent("2001"), ListedEvent("2002")],
               {"2001": _detail("2001", "2026-10-01", "고리2호기", "가"), "2002": _detail("2002", "2026-10-02", "고리3호기", "나")})
    with pytest.raises(RuntimeError):
        collect(src, index, tmp_path / "reports")
    rows = read_index(index)
    assert len(rows) == len(read_index(INDEX_CSV)) + 1 and rows[0]["OPIS_eventSeqn"] == "2001"
    assert (tmp_path / "reports" / "2026" / rows[0]["폴더"]).is_dir()


def test_comma_in_unit_does_not_shift_columns(index: Path, tmp_path: Path) -> None:
    src = FakeSource([ListedEvent("2001")], {"2001": _detail("2001", "2026-10-01", "고리 3,4호기", "가")})
    collect(src, index, tmp_path / "reports")
    line = index.read_bytes().split(b"\r\n")[1].decode()
    assert line.count(",") == 10  # 마지막 열 고장원인(목록 원인 칸이 없으면 빈 칸)
    row = read_index(index)[0]
    assert row["OPIS_eventSeqn"] == "2001" and row["호기"] == "고리3，4호기" and row["폴더"] == "2026-10-01_고리3，4호기"
    assert row["고장원인"] == ""


def test_index_csv_has_failure_cause_for_every_row() -> None:
    """index.csv 마지막 열 고장원인 = OPIS 목록 원인 칸 표기 그대로 (원인유형 태그 CAUSE_TAGS와 다른 값)."""
    from pipeline.collect import HEADER

    head = INDEX_CSV.read_bytes().split(b"\r\n", 1)[0].decode("utf-8-sig").split(",")
    assert head == HEADER
    allowed = {"인적 오류", "기계 결함", "전기 결함", "계측 결함", "외부 영향", "기타"}
    assert all(r["고장원인"] in allowed for r in read_index(INDEX_CSV))


def test_module_run_catches_adapter_errors(monkeypatch: pytest.MonkeyPatch, index: Path) -> None:
    """`python -m pipeline.collect`로 실행해도 어댑터가 던진 SourceError를 잡아 종료 코드 4로 끝낸다 (traceback 아님)."""
    import runpy
    import warnings

    import pipeline.opis

    class Down:
        def __init__(self, *a: object, **k: object) -> None: ...

        def list_events(self, since: date) -> list[ListedEvent]:
            raise SourceError("목록: 4회 시도 실패")

    monkeypatch.setattr(pipeline.opis, "OpisSource", Down)
    monkeypatch.setattr("sys.argv", ["collect", "--list-url", "https://opis.example/list", "--index", str(index)])
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)  # runpy: 이미 import된 모듈을 __main__으로 다시 실행
        with pytest.raises(SystemExit) as exit_info:
            runpy.run_module("pipeline.collect", run_name="__main__")
    assert exit_info.value.code == 4


def test_cli_prints_excluded_count_by_reason(monkeypatch: pytest.MonkeyPatch, index: Path, capsys: pytest.CaptureFixture[str]) -> None:
    import pipeline.opis

    class Listed:
        def __init__(self, *a: object) -> None: ...

        def list_events(self, since: date) -> list[ListedEvent]:
            return [ListedEvent("2005", "(조사중) 가", date(2026, 11, 1), "고리2호기", "평가예정"),
                    ListedEvent("2006", "나", date(2026, 10, 2), "고리2호기", "-"),
                    ListedEvent("2007", "다", date(2026, 10, 3), "고리3호기", "-"),
                    ListedEvent("2001", "라", date(2026, 10, 1), "고리4호기", "0")]

    monkeypatch.setattr(pipeline.opis, "OpisSource", Listed)
    assert main(["--index", str(index), "--dry-run"]) == 0
    out = capsys.readouterr().out
    assert "기존 0건 · 제외 3건(등급 평가예정 1 · 등급 비대상 2) · 신규 1건" in out
    assert "  제외: eventSeqn=2006 (등급 비대상)" in out and "  신규(dry-run): eventSeqn=2001" in out


def test_only_takes_listed_seqns_and_keeps_rules(index: Path, tmp_path: Path) -> None:
    """--only: 지정한 eventSeqn만 본다. 기존·등급 '-' 제외 규칙은 그대로, 목록에 없는 번호는 실패로 알린다 (12-16 KO 결정)."""
    known = _existing()[0]
    listed = [
        ListedEvent("9954", "한빛1호기 가상 사건", date(2019, 5, 11), "한빛 1호기", "2"),
        ListedEvent("9955", "지정 안 한 사건", date(2019, 6, 1), "고리2호기", "0"),
        ListedEvent("9957", "등급 비대상 사건", date(2019, 7, 1), "고리3호기", "-"),
        known,
    ]
    src = FakeSource(listed, {"9954": _detail("9954", "2019-05-11", "한빛 1호기", "가")})
    only = frozenset({"9954", "9957", known.external_id, "9999"})
    res = collect(src, index, tmp_path / "reports", since=date(2017, 1, 1), only=only)
    assert src.fetched == ["9954"] and res.added == ["2019-05-11_한빛1호기"] and res.known == 1
    assert res.excluded == [("eventSeqn=9957", "등급 비대상")]
    assert len(res.errors) == 1 and "eventSeqn=9999" in res.errors[0]
    assert (tmp_path / "reports" / "2019" / "2019-05-11_한빛1호기").is_dir()

    dry = collect(FakeSource(listed, {}), index, tmp_path / "reports", since=date(2017, 1, 1), dry_run=True, only=frozenset({"9955"}))
    assert dry.pending == ["9955"] and dry.excluded == [] and not dry.errors


def test_cli_only_parses_and_rejects_bad_list(monkeypatch: pytest.MonkeyPatch, index: Path, capsys: pytest.CaptureFixture[str]) -> None:
    import pipeline.opis

    class Listed:
        def __init__(self, *a: object) -> None: ...

        def list_events(self, since: date) -> list[ListedEvent]:
            assert since == date(2017, 1, 1)
            return [ListedEvent("9954", "가", date(2019, 5, 10), "한빛1호기", "2"), ListedEvent("2001", "나", date(2026, 1, 1))]

    monkeypatch.setattr(pipeline.opis, "OpisSource", Listed)
    assert main(["--index", str(index), "--since", "2017-01-01", "--only", "9954, 9959", "--dry-run"]) == 4
    captured = capsys.readouterr()
    assert "신규(dry-run): eventSeqn=9954" in captured.out and "2001" not in captured.out and "eventSeqn=9959" in captured.err
    with pytest.raises(SystemExit) as exit_info:
        main(["--index", str(index), "--only", "9954,abc"])
    assert exit_info.value.code == 2
