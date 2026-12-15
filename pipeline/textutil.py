"""원문 대조용 정규식 도구 (04_TRD 6-1 규칙 기반 사전 검사: 원문 숫자 대조)."""
from __future__ import annotations

import re

_TIME = re.compile(r"(?<![\d:.])(\d{1,2}):(\d{2})(?::(\d{2}))?(?![\d:])")
# 단위 붙은 수치 (긴 단위를 먼저: mm가 m보다 앞).
# 기기번호 끝 숫자는 수치가 아니다: 'V22 개방'을 '22개'로 읽어 maintenance 초안이 3회차 내내
# "원문에 없는 수치 '22개'"로 막혔다 (run 49212593834). 숫자 앞이 영문·하이픈이면 건너뛴다.
_QTY = re.compile(
    r"(?<![\d.,A-Za-z-])(\d+(?:[.,]\d+)*)\s*(mSv/yr|mSv|MWth|MWe|kg|mm|cm|m|℃|°C|%|Bq|개소|개|회|분|시간)(?![A-Za-z])"
)


# 기기번호: 숫자-영문(3221-V1, 7314-PV71) 또는 영문+숫자(ME-28, FR1, SG1)
_TAG = re.compile(r"(?<![A-Za-z0-9-])(?:\d{3,5}-[A-Z]{1,4}\d{0,3}|[A-Z]{1,4}-?\d{1,3})(?![A-Za-z0-9])")
# 영문 약어(COG, HPJB). 흔한 약어는 문서 빈도로 거른다 (grounding.PageIndex)
_ACRONYM = re.compile(r"(?<![A-Za-z0-9-])[A-Z]{2,6}(?![A-Za-z0-9]|-\d)")


def tags_in(text: str) -> set[str]:
    """기기번호 '3211-P4', 'ME-28' → 하이픈을 없앤 표기 {'3211P4', 'ME28'} (원문 표기 차이 흡수)."""
    return {t.replace("-", "") for t in _TAG.findall(text or "")}


def acronyms_in(text: str) -> set[str]:
    return set(_ACRONYM.findall(text or ""))


def times_list(text: str) -> list[str]:
    """적힌 순서대로 시각 목록. '4:00' → '04:00', 초가 있으면 '20:55:50'처럼 그대로 둔다."""
    out = []
    for h, m, s in _TIME.findall(text or ""):
        if int(h) < 24 and int(m) < 60 and (not s or int(s) < 60):
            out.append(f"{int(h):02d}:{m}" + (f":{s}" if s else ""))
    return out


def times_in(text: str) -> set[str]:
    """'4:00', '04:00' → {'04:00'}. 범위 '18:20~18:41'은 두 시각 모두. 초까지 적힌 '20:55:50'은 초까지 한 토큰."""
    return set(times_list(text))


def time_sort_key(label: str | None) -> str:
    """정렬용 'HH:MM:SS' (첫 시각, 초가 없으면 :00). 시각이 없으면 '00:00:00'. 20:55:50 > 20:55."""
    ts = times_list(label or "")
    if not ts:
        return "00:00:00"
    return ts[0] if len(ts[0]) == 8 else ts[0] + ":00"


def quantities_in(text: str) -> set[str]:
    """'7,436 mm' → {'7436mm'}. 쉼표·공백을 없애 원문과 표기 차이를 줄인다."""
    return {num.replace(",", "") + unit.replace("°C", "℃") for num, unit in _QTY.findall(text or "")}


def sentences(text: str) -> list[str]:
    """문장 단위 분리: 종결부호(. ! ?) 뒤 공백, 줄바꿈, 가운뎃점 구분자 기준. 빈 조각은 버린다.

    시각('04:32')은 콜론이라 종결부호에 걸리지 않는다."""
    parts = re.split(r"(?<=[.!?])\s+|\n+|\s·\s", text or "")
    return [p.strip() for p in parts if p.strip()]


def squash(text: str) -> str:
    """원문 포함 여부 비교용: 공백·쉼표 제거."""
    return re.sub(r"[\s,]+", "", text or "").replace("°C", "℃")


def squash_loose(text: str) -> str:
    """기한·기기번호 대조용: squash + 하이픈·따옴표 제거 ("'26.4" ≈ "’26.4", "ME-28" ≈ "ME28")."""
    return re.sub(r"[-'‘’`\"“”]", "", squash(text))
