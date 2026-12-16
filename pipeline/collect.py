"""① collect: 사건 소스 목록 → 신규 감지 → 상세 → PDF 2종 → data/reports + index.csv (04_TRD 6절, T2.1).

CLI:
  python -m pipeline.collect [--dry-run]
  python -m pipeline.collect --since 2017-01-01 --only 954,959   # 기본 범위 밖 특정 사건만 (12-16 KO 결정, 2017~2020 인적오류 선별)

- 목록 = OPIS "사고·고장 검색"(기본 주소는 opis.py `LIST_URL`, `OPIS_LIST_URL`로 바꿀 수 있다). 0·1·2등급 사건이 모두 나온다(2026-12-16부터).
- --only: 목록에서 이 eventSeqn만 본다(나머지 행은 세지도 않는다). 아래 신규·제외 규칙은 그대로이고, 목록에 없는 번호는 실패로 알린다.
- 신규 = index.csv `OPIS_eventSeqn`에 없는 eventSeqn. 기존 사건은 상세·PDF를 다시 받지 않는다(멱등).
- 제외(사유별 건수를 출력): 발생일이 --since(기본 2021-01-01, 기존 수집 범위) 이전인 목록 행(상세 요청 전에 거른다),
  목록 등급이 '-'(등급 비대상, 조사보고서만 있음 — 차후 검토) 또는 '평가예정'(등급평가 전, 평가 뒤 다음 실행에서 받는다),
  하나로(연구로) 사건(호기·사건명에 '하나로'/'HANARO').
- 저장: `data/reports/YYYY/YYYY-MM-DD_호기/YYYY-MM-DD_호기_{조사보고서,등급평가}.pdf`, index.csv에는 기존 행을 그대로 두고
  새 행만 머리글 바로 아래(최신 먼저)에 넣는다. 마지막 열 `고장원인`은 목록 행의 원인 칸을 그대로 쓴다. 두 PDF를 모두 받아야 그 사건을 기록한다(하나라도 실패하면 다음 실행에서 다시).
- DB·Storage 적재는 하지 않는다(T2.2).

종료 코드: 0 완료(신규 없음 포함) · 2 인자 오류 · 4 목록 실패 또는 일부 사건 실패(성공한 사건은 저장됨)
"""
from __future__ import annotations

import argparse
import csv
import os
import re
import sys
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from pathlib import Path
from typing import Protocol

from .config import INDEX_CSV, REPORTS_DIR
from .schemas import DocKind

DEFAULT_SINCE = date(2021, 1, 1)
HEADER = ["사건발생일", "시각", "호기", "사건명", "등급", "안전문화결여_등급상향", "안건번호", "OPIS_eventSeqn", "폴더", "파일", "고장원인"]
DOC_SUFFIX: dict[DocKind, str] = {"investigation": "조사보고서", "grade": "등급평가"}
EXCLUDE_WORDS = ("하나로", "hanaro")
# 목록 등급 → 제외 사유. '-' = 등급 비대상(등급평가 PDF 없음), 평가예정 = 아직 등급평가 전
EXCLUDE_GRADES = {"-": "등급 비대상", "평가예정": "등급 평가예정"}


class SourceError(Exception):
    """소스 접근·해석 실패 (재시도 후)."""


@dataclass(frozen=True)
class ListedEvent:
    external_id: str  # OPIS eventSeqn. 목록에 상세 링크가 없는 행(연구로)은 ""
    title: str = ""
    occurred_on: date | None = None
    unit: str = ""
    grade: str = ""  # 목록의 등급 칸 그대로("0"·"1"·"-"·"평가예정"). 모르면 ""
    cause: str = ""  # 목록의 원인 칸 = 고장원인("인적 오류"·"기계 결함" …, OPIS 표기 그대로). 원인유형 태그(CAUSE_TAGS)와 다르다


@dataclass(frozen=True)
class DocLink:
    kind: DocKind
    url: str
    params: tuple[tuple[str, str], ...] = ()  # 있으면 form POST (OPIS 첨부)


@dataclass(frozen=True)
class EventDetail:
    external_id: str
    occurred_on: date
    occurred_time: str | None
    unit: str
    title: str
    grade: str | None
    safety_culture_upgrade: bool | None
    agenda_no: str | None
    documents: tuple[DocLink, ...]


class EventSource(Protocol):
    """사건 소스 포트 (04_TRD 14.3·14.5: OPIS 외 소스 확장 예정 + 테스트 대역)."""

    id: str

    def list_events(self, since: date) -> list[ListedEvent]: ...

    def fetch_detail(self, ref: ListedEvent) -> EventDetail: ...

    def download(self, link: DocLink) -> bytes: ...


# ---------------------------------------------------------------- 규칙 (순수 함수)


def is_excluded(*texts: str) -> bool:
    """하나로(연구로) 사건 (02_브레인스토밍 0절 '확정', 03_PRD F-ADM-01)."""
    joined = re.sub(r"\s+", "", " ".join(texts)).lower()
    return any(w in joined for w in EXCLUDE_WORDS)


def _field(s: str | None) -> str:
    """index.csv는 따옴표 없는 단순 CSV로 읽힌다(src/domain/indexCsv.ts) → 쉼표·줄바꿈·따옴표를 없앤다."""
    return re.sub(r"\s+", " ", (s or "").replace(",", "，").replace('"', "'")).strip()


def unit_name(unit: str) -> str:
    """'고리 3호기' → '고리3호기' (기존 폴더 규칙). 쉼표는 index.csv 열을 밀어내므로 전각으로 바꾼다."""
    return re.sub(r"[\s\\/:*?\"<>|]+", "", unit).replace(",", "，")


def grade_text(grade: str | None) -> str:
    m = re.search(r"\d+", grade or "")
    return f"{m.group()} 등급" if m else _field(grade)


def folder_name(d: EventDetail, taken: set[str]) -> str:
    """`YYYY-MM-DD_호기` (03_PRD F-ADM-01). 같은 날 같은 호기가 이미 있으면 `_eventSeqn`을 붙인다."""
    base = f"{d.occurred_on.isoformat()}_{unit_name(d.unit)}"
    return base if base not in taken else f"{base}_{d.external_id}"


def index_row(d: EventDetail, folder: str, cause: str = "") -> list[str]:
    """index.csv 한 행(HEADER 순서). cause = 목록의 고장원인(상세 쪽이 아니라 목록 행에서 온다)."""
    files = ";".join(f"{folder}_{DOC_SUFFIX[k]}.pdf" for k in ("investigation", "grade"))
    culture = "" if d.safety_culture_upgrade is None else str(int(d.safety_culture_upgrade))
    return [
        d.occurred_on.isoformat(), d.occurred_time or "", unit_name(d.unit), _field(d.title),
        grade_text(d.grade), culture, _field(d.agenda_no), d.external_id, folder, files, _field(cause),
    ]


# ---------------------------------------------------------------- index.csv


def read_index(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def insert_rows(path: Path, rows: list[list[str]]) -> None:
    """기존 행은 바이트 그대로 두고 새 행만 머리글 아래에 넣는다 (BOM·CRLF 유지)."""
    if not rows:
        return
    raw = path.read_bytes()
    nl = b"\r\n" if b"\r\n" in raw else b"\n"
    head, _, rest = raw.partition(nl)
    new = b"".join(",".join(r).encode("utf-8") + nl for r in rows)
    tmp = path.with_suffix(".csv.tmp")
    tmp.write_bytes(head + nl + new + rest)
    tmp.replace(path)


# ---------------------------------------------------------------- 유스케이스


@dataclass
class CollectResult:
    added: list[str] = field(default_factory=list)  # 폴더명
    pending: list[str] = field(default_factory=list)  # dry-run: 받을 eventSeqn
    known: int = 0
    excluded: list[tuple[str, str]] = field(default_factory=list)  # (사건, 사유)
    errors: list[str] = field(default_factory=list)


def collect(
    source: EventSource,
    index_csv: Path = INDEX_CSV,
    reports_dir: Path = REPORTS_DIR,
    *,
    since: date = DEFAULT_SINCE,
    dry_run: bool = False,
    only: frozenset[str] | None = None,
) -> CollectResult:
    """신규 사건만 받아 저장한다. 목록 자체가 실패하면 SourceError."""
    existing = read_index(index_csv)
    known = {r["OPIS_eventSeqn"].strip() for r in existing}
    taken = {r["폴더"] for r in existing}
    res = CollectResult()
    rows: list[list[str]] = []
    unseen = set(only or ())

    try:
        for ref in source.list_events(since):
            if only is not None:
                if ref.external_id not in only:
                    continue
                unseen.discard(ref.external_id)
            label = f"eventSeqn={ref.external_id}" if ref.external_id else f"{ref.occurred_on} {ref.unit}".strip()
            if ref.occurred_on is not None and ref.occurred_on < since:
                res.excluded.append((label, f"{since.isoformat()} 이전"))
                continue
            if ref.external_id in known:
                res.known += 1
                continue
            if is_excluded(ref.unit, ref.title):
                res.excluded.append((label, "하나로"))
                continue
            if ref.grade.strip() in EXCLUDE_GRADES:
                res.excluded.append((label, EXCLUDE_GRADES[ref.grade.strip()]))
                continue
            if not ref.external_id:
                res.errors.append(f"{label}: 목록에 상세 링크가 없음 — OPIS에서 직접 확인")
                continue
            if dry_run:
                res.pending.append(ref.external_id)
                continue
            try:
                d = source.fetch_detail(ref)
                if is_excluded(d.unit, d.title):
                    res.excluded.append((label, "하나로"))
                    continue
                if d.occurred_on < since:
                    res.excluded.append((label, f"{since.isoformat()} 이전"))
                    continue
                kinds = {link.kind: link for link in d.documents}
                missing = [DOC_SUFFIX[k] for k in DOC_SUFFIX if k not in kinds]
                if missing:
                    raise SourceError(f"eventSeqn={ref.external_id}: 첨부 없음({', '.join(missing)}) — 다음 실행에서 다시 확인")
                blobs = {k: source.download(kinds[k]) for k in DOC_SUFFIX}
            except SourceError as e:
                res.errors.append(str(e))
                continue

            folder = folder_name(d, taken)
            target = reports_dir / folder[:4] / folder
            target.mkdir(parents=True, exist_ok=True)
            for k, data in blobs.items():
                tmp = target / f"{folder}_{DOC_SUFFIX[k]}.pdf.part"
                tmp.write_bytes(data)
                tmp.replace(target / f"{folder}_{DOC_SUFFIX[k]}.pdf")
            taken.add(folder)
            known.add(ref.external_id)
            rows.append(index_row(d, folder, ref.cause))
            res.added.append(folder)
        res.errors += [f"eventSeqn={s}: --only로 지정했지만 목록({since.isoformat()}~)에 없음 — --since 확인" for s in sorted(unseen, key=int)]
    finally:
        # 중간에 멈춰도(예상 밖 오류·Ctrl-C) 이미 저장한 PDF의 행은 남긴다. 최신(발생일) 먼저
        insert_rows(index_csv, sorted(rows, key=lambda r: r[0], reverse=True))
    return res


# ---------------------------------------------------------------- CLI


def _seqns(text: str) -> frozenset[str]:
    items = [t.strip() for t in text.split(",") if t.strip()]
    if not items or not all(t.isdigit() for t in items):
        raise argparse.ArgumentTypeError("쉼표로 구분한 eventSeqn 숫자 목록이어야 합니다 (예 954,959)")
    return frozenset(items)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.collect", description="OPIS 신규 사건 수집 (T2.1)")
    from .opis import DETAIL_URL, LIST_URL, OpisSource  # 어댑터 조립은 여기 한 곳

    ap.add_argument("--list-url", default=os.environ.get("OPIS_LIST_URL") or LIST_URL,
                    help="OPIS 사고·고장 검색 주소 (환경변수 OPIS_LIST_URL, 기본 %(default)s)")
    ap.add_argument("--detail-url", default=os.environ.get("OPIS_DETAIL_URL") or DETAIL_URL,
                    help="상세 주소, {seqn} 자리표시 (환경변수 OPIS_DETAIL_URL, 기본 %(default)s)")
    ap.add_argument("--since", type=date.fromisoformat, default=DEFAULT_SINCE, help="이 날짜 이후 발생 사건만 (기본 2021-01-01)")
    ap.add_argument("--only", type=_seqns, help="이 eventSeqn만 받는다(쉼표 구분, 예 954,959). 기본 범위 밖이면 --since도 넓힌다")
    ap.add_argument("--index", type=Path, default=INDEX_CSV)
    ap.add_argument("--reports", type=Path, default=REPORTS_DIR)
    ap.add_argument("--dry-run", action="store_true", help="목록만 읽어 신규 eventSeqn을 보여 준다 (상세·PDF·파일 쓰기 없음)")
    args = ap.parse_args(argv)

    if "{seqn}" not in args.detail_url:
        ap.error("--detail-url(OPIS_DETAIL_URL)에 {seqn} 자리표시가 필요합니다")
    source = OpisSource(args.list_url, args.detail_url)
    try:
        res = collect(source, args.index, args.reports, since=args.since, dry_run=args.dry_run, only=args.only)
    except SourceError as e:
        print(f"목록 수집 실패: {e}", file=sys.stderr)
        return 4
    reasons = Counter(reason for _, reason in res.excluded)
    by_reason = f"({' · '.join(f'{r} {n}' for r, n in reasons.items())})" if reasons else ""
    print(f"기존 {res.known}건 · 제외 {len(res.excluded)}건{by_reason} · 신규 {len(res.added) if not args.dry_run else len(res.pending)}건")
    for name in res.added:
        print(f"  추가: {name}")
    for seqn in res.pending:
        print(f"  신규(dry-run): eventSeqn={seqn}")
    for label, reason in res.excluded:
        print(f"  제외: {label} ({reason})")
    for e in res.errors:
        print(f"  실패: {e}", file=sys.stderr)
    if res.added and any(r["안전문화결여_등급상향"] == "" for r in read_index(args.index) if r["폴더"] in res.added):
        print("  주의: 안전문화 결여 등급상향 여부는 OPIS 상세 쪽에 없어 비워 두었습니다. 등급평가 PDF를 보고 index.csv에 직접 채우세요.", file=sys.stderr)
    return 4 if res.errors else 0


if __name__ == "__main__":
    # `python -m pipeline.collect`는 이 파일을 __main__으로 한 번 더 읽는다. 여기 main()을 바로 부르면 어댑터(opis.py)가 던지는
    # pipeline.collect.SourceError와 이 모듈의 SourceError가 서로 다른 클래스가 되어 except에 잡히지 않는다.
    from pipeline.collect import main as _main

    sys.exit(_main())
