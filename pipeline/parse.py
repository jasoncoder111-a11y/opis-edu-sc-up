"""T2.3 parse: PyMuPDF로 쪽별 텍스트를 뽑고 섹션 번호 기준으로 나눈다.

- 쪽 번호는 PDF 물리 쪽(1부터)을 쓴다. 인용(citations.page)이 이 번호를 가리킨다.
- 섹션 제목 후보는 정규식으로 찾고, **번호 순서가 이어지는 것만** 섹션으로 인정한다
  (예: 3.2.3 다음의 "2.0 감속재 유출시"는 본문 인용이므로 제외, 붙임 목록의 "1. 사건전개 개략도"도 제외).
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path

import pymupdf

from .config import REPO_ROOT, EventRef
from .schemas import DocKind, Page, ParsedDocument, ParsedEvent, Section

_NUMERIC = re.compile(r"^(\d{1,2}(?:\.\d{1,2}){0,3})\.?\s+([^\d\s].{0,58})$")
_ROMAN = re.compile(r"^(I|II|III|IV|V|VI|VII|VIII|IX|X)\.\s+(\S.{0,58})$")
_APPENDIX = re.compile(r"^붙\s*임\s*(\d{1,2})(?:\s+(\S.{0,58}))?$")
_APPENDIX_LIST = re.compile(r"^붙\s*임$")  # 붙임 목록 시작 줄
_PAGE_LABEL = re.compile(r"^-\s*(\d{1,3})\s*-$")


def _is_successor(prev: tuple[int, ...] | None, cand: tuple[int, ...]) -> bool:
    """cand가 prev 다음에 올 수 있는 번호인가 (자식 x.1, 형제 x+1, 상위 형제)."""
    if prev is None:
        return cand == (1,)
    if cand == prev + (1,):
        return True
    for k in range(len(prev), 0, -1):
        if cand == prev[: k - 1] + (prev[k - 1] + 1,):
            return True
    return False


def split_sections(pages: list[Page]) -> list[Section]:
    """쪽 텍스트에서 섹션 경계를 찾는다. 첫 제목 앞은 "0"(표지·요약) 섹션."""
    found: list[tuple[str, str, int]] = []  # (번호, 제목, 시작 쪽)
    prev_num: tuple[int, ...] | None = None
    prev_appendix = 0
    in_appendix = False
    for p in pages:
        for raw in p.text.splitlines():
            line = raw.strip()
            if not line:
                continue
            if _APPENDIX_LIST.match(line):
                if not in_appendix:
                    found.append(("붙임", "붙임 목록", p.page))
                    in_appendix = True
                continue
            if m := _APPENDIX.match(line):
                n = int(m.group(1))
                if n == prev_appendix + 1:
                    found.append((f"붙임 {n}", (m.group(2) or "").strip(), p.page))
                    prev_appendix, in_appendix = n, True
                continue
            if in_appendix:
                continue
            if m := _ROMAN.match(line):
                found.append((m.group(1), m.group(2).strip(), p.page))
                prev_num = None  # 로마 숫자 장이 바뀌면 번호를 다시 1부터
                continue
            if m := _NUMERIC.match(line):
                cand = tuple(int(x) for x in m.group(1).split("."))
                if _is_successor(prev_num, cand):
                    found.append((m.group(1), m.group(2).strip(), p.page))
                    prev_num = cand
    last_page = pages[-1].page if pages else 1
    sections: list[Section] = []
    if not found:
        sections.append(Section(number="0", title="표지·요약", start_page=1, end_page=last_page))
    elif found[0][2] > 1:
        sections.append(Section(number="0", title="표지·요약", start_page=1, end_page=found[0][2] - 1))
    for i, (num, title, start) in enumerate(found):
        nxt = found[i + 1][2] if i + 1 < len(found) else last_page
        # 다음 섹션이 같은 쪽에서 시작하면 이 섹션도 그 쪽까지 걸친다
        sections.append(Section(number=num, title=title, start_page=start, end_page=max(start, nxt)))
    return sections


def parse_pdf(path: Path, kind: DocKind) -> ParsedDocument:
    data = path.read_bytes()
    pages: list[Page] = []
    with pymupdf.open(stream=data, filetype="pdf") as doc:
        for i, pg in enumerate(doc):
            text = pg.get_text()
            label = None
            for line in text.splitlines()[:3]:
                if m := _PAGE_LABEL.match(line.strip()):
                    label = m.group(1)
                    break
            pages.append(Page(page=i + 1, label=label, text=text))
    try:
        rel = str(path.resolve().relative_to(REPO_ROOT))
    except ValueError:
        rel = path.name
    return ParsedDocument(
        kind=kind,
        file=rel,
        sha256=hashlib.sha256(data).hexdigest(),
        page_count=len(pages),
        pages=pages,
        sections=split_sections(pages),
    )


def parse_event(ref: EventRef) -> ParsedEvent:
    return ParsedEvent(event_id=ref.id, documents=[parse_pdf(path, kind) for kind, path in ref.documents])
