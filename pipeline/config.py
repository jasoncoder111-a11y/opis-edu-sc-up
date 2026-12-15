"""경로와 사건 원천(index.csv) 조회."""
from __future__ import annotations

import csv
import re
from dataclasses import dataclass
from pathlib import Path

from .schemas import DocKind

PIPELINE_DIR = Path(__file__).resolve().parent
REPO_ROOT = PIPELINE_DIR.parent
DATA_DIR = REPO_ROOT / "data"
INDEX_CSV = DATA_DIR / "index.csv"
REPORTS_DIR = DATA_DIR / "reports"
DEFAULT_OUT_DIR = PIPELINE_DIR / "out"
PROMPTS_DIR = PIPELINE_DIR / "prompts"
PROFILES_FILE = PIPELINE_DIR / "profiles.json"
RUBRICS_FILE = PIPELINE_DIR / "rubrics.json"

JOB_MODES = ("operator", "maintenance", "other")


@dataclass(frozen=True)
class EventRef:
    """index.csv 한 행. id는 폴더명과 같은 안정 키 `YYYY-MM-DD_호기`."""

    id: str
    event_date: str
    event_time: str | None
    unit: str
    title: str
    ines_grade: int | None
    safety_culture_upgrade: bool
    agenda_no: str | None
    opis_event_seqn: int | None
    documents: tuple[tuple[DocKind, Path], ...]


def _doc_kind(filename: str) -> DocKind | None:
    if "조사보고서" in filename:
        return "investigation"
    if "등급평가" in filename:
        return "grade"
    return None


def _grade(text: str) -> int | None:
    m = re.search(r"\d+", text or "")
    return int(m.group()) if m else None


def list_event_ids(index_csv: Path = INDEX_CSV) -> list[str]:
    """index.csv의 폴더명(사건 ID)을 파일 순서대로."""
    with index_csv.open(encoding="utf-8-sig", newline="") as f:
        return [row["폴더"] for row in csv.DictReader(f)]


def load_event(event_id: str, index_csv: Path = INDEX_CSV, reports_dir: Path = REPORTS_DIR) -> EventRef:
    """index.csv에서 사건을 찾는다. 없으면 KeyError."""
    with index_csv.open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            if row["폴더"] != event_id:
                continue
            folder = reports_dir / row["사건발생일"][:4] / row["폴더"]
            docs: list[tuple[DocKind, Path]] = []
            for name in filter(None, (n.strip() for n in row["파일"].split(";"))):
                kind = _doc_kind(name)
                if kind:
                    docs.append((kind, folder / name))
            seqn = row.get("OPIS_eventSeqn", "").strip()
            return EventRef(
                id=row["폴더"],
                event_date=row["사건발생일"],
                event_time=row["시각"].strip() or None,
                unit=row["호기"],
                title=row["사건명"],
                ines_grade=_grade(row["등급"]),
                safety_culture_upgrade=row["안전문화결여_등급상향"].strip() == "1",
                agenda_no=row["안건번호"].strip() or None,
                opis_event_seqn=int(seqn) if seqn.isdigit() else None,
                documents=tuple(docs),
            )
    raise KeyError(f"index.csv에 없는 사건: {event_id}")
