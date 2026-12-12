"""원문 대조용 정규식 도구 (04_TRD 6-1 규칙 기반 사전 검사: 원문 숫자 대조)."""
from __future__ import annotations

import re

_TIME = re.compile(r"(?<![\d:.])(\d{1,2}):(\d{2})(?![\d:])")
# 단위 붙은 수치 (긴 단위를 먼저: mm가 m보다 앞)
_QTY = re.compile(
    r"(?<![\d.,])(\d+(?:[.,]\d+)*)\s*(mSv/yr|mSv|MWth|MWe|kg|mm|cm|m|℃|°C|%|Bq|개소|개|회|분|시간)(?![A-Za-z])"
)


def times_in(text: str) -> set[str]:
    """'4:00', '04:00' → {'04:00'}. 범위 '18:20~18:41'은 두 시각 모두."""
    out = set()
    for h, m in _TIME.findall(text or ""):
        if int(h) < 24 and int(m) < 60:
            out.add(f"{int(h):02d}:{m}")
    return out


def quantities_in(text: str) -> set[str]:
    """'7,436 mm' → {'7436mm'}. 쉼표·공백을 없애 원문과 표기 차이를 줄인다."""
    return {num.replace(",", "") + unit.replace("°C", "℃") for num, unit in _QTY.findall(text or "")}


def squash(text: str) -> str:
    """원문 포함 여부 비교용: 공백·쉼표 제거."""
    return re.sub(r"[\s,]+", "", text or "").replace("°C", "℃")
