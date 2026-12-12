"""docs/06_tasklist.md의 체크 표시로 진척률을 계산해 docs/08_진척현황.md의 표를 갱신한다.

사용: python3 scripts/progress.py
[x] 완료 = 1, [~] 진행 = 0.5, [ ] 남음 = 0 으로 센다. P2 이후 항목은 MVP 진척률에서 뺀다.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TASKS = ROOT / "docs" / "06_tasklist.md"
DOC = ROOT / "docs" / "08_진척현황.md"
START, END = "<!-- progress:start -->", "<!-- progress:end -->"


def count(section: str) -> tuple[int, int, int]:
    return tuple(len(re.findall(r"\| T[\d.]+ \| \[" + m + r"\]", section)) for m in ("x", "~", " "))  # type: ignore[return-value]


def table(text: str) -> str:
    rows, tot = [], [0, 0, 0]
    for sec in re.split(r"\n(?=## )", text):
        head = sec.splitlines()[0]
        if not head.startswith("## M"):
            continue
        x, p, o = count(sec)
        n = x + p + o
        pct = round((x + 0.5 * p) / n * 100) if n else 0
        rows.append(f"| {head[3:]} | {x} | {p} | {o} | {pct}% |")
        tot = [tot[0] + x, tot[1] + p, tot[2] + o]
    n = sum(tot)
    pct = round((tot[0] + 0.5 * tot[1]) / n * 100) if n else 0
    kst = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M KST")
    return "\n".join([
        f"갱신: {kst} · MVP(M0~M8) 전체 **{pct}%** (완료 {tot[0]} · 진행 {tot[1]} · 남음 {tot[2]}, 총 {n}건)",
        "",
        "| 마일스톤 | 완료 | 진행 | 남음 | 진척 |",
        "|---|---|---|---|---|",
        *rows,
    ])


def main() -> None:
    doc = DOC.read_text(encoding="utf-8")
    new = re.sub(re.escape(START) + r".*?" + re.escape(END), START + "\n" + table(TASKS.read_text(encoding="utf-8")) + "\n" + END, doc, flags=re.S)
    DOC.write_text(new, encoding="utf-8")
    print(table(TASKS.read_text(encoding="utf-8")))


if __name__ == "__main__":
    main()
