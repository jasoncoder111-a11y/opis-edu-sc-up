"""파일럿 사전·사후 퀴즈와 사후 설문 응답(Google Forms CSV)을 묶어 T8.7 리포트용 지표를 계산한다.

사용 (파일럿 자료 폴더는 저장소 밖에 둔다):
  python scripts/pilot_report.py \
    --pre  "<저장소 밖>/사전.csv" --post "<저장소 밖>/사후.csv" \
    --key  "<저장소 밖>/01_사전사후퀴즈.md" --survey "<저장소 밖>/05_폼만들기.gs" \
    [--funnel "<저장소 밖>/funnel.txt" | --invited 20 --signed-in 15 --completed 12] \
    [--out "<저장소 밖>/결과_집계.md"]

- 정답은 저장소에 두지 않는다. `--key`로 받은 퀴즈 문서의 "### 문항 N" 보기(- A. …)와
  "정답: **C** (B형: **B**)" 줄에서 읽는다. 사전 = A형, 사후 = B형(보기 순서만 거꾸로).
- 설문 문항 번호(3-1 등)는 `--survey`로 받은 폼 스크립트의 SURVEY 목록 제목과 CSV 머리글을 맞춰 찾는다.
- 사람은 참가 코드(기본: 머리글에 "참가 코드"가 든 열)로 짝짓는다. 코드는 읽자마자 실행마다 새 비밀값으로
  해시하고, 원래 값은 출력·저장하지 않는다. 같은 코드가 여러 번이면 각 파일에서 먼저 낸(위쪽) 응답만 쓴다.
- 참가자 자료(CSV)와 결과 파일은 저장소 안 경로를 받지 않는다(공개 저장소, 개인정보 보호).
- 표준 라이브러리만 쓴다.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import hmac
import json
import os
import re
import sys
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
QUESTIONS = 6
TARGET_GAIN_PP = 20.0  # PRD 8절: 사전·사후 정답률 +20%p
SMALL_N = 10  # 이 인원 미만이면 "참고값"으로 표시
MIN_CELL = 3  # 직무·경력 등 한 칸이 이보다 적으면 따로 보고하지 않음(개인 식별 방지)
CEILING = 80.0  # 사전 정답률이 이 값을 넘으면 천장 효과 안내
LETTERS = "ABCD"
COMPLETED_PREFIX = "끝까지"  # 설문 1-5 "끝까지 마쳤다"
SEEN_LABEL = "보았다"  # 설문 6-1
FREE_TEXT_ITEMS = ("3-6", "1-6", "6-4", "8-1", "8-2", "8-3", "8-4")
FUNNEL_ALIASES = {
    "초대": "invited", "invited": "invited",
    "로그인": "signed_in", "signed_in": "signed_in", "signed-in": "signed_in",
    "완료": "completed", "completed": "completed",
}


class ReportError(Exception):
    pass


def norm(s: str) -> str:
    return re.sub(r"\s+", " ", unicodedata.normalize("NFC", s or "")).strip()


# ---------- 입력 읽기 ----------


@dataclass
class Question:
    no: int
    options: dict[str, str]  # A형 글자 → 보기 문장
    answer_a: str  # A형 정답 글자
    answer_b: str  # B형 정답 글자

    @property
    def correct_text(self) -> str:
        return norm(self.options[self.answer_a])


def parse_key(text: str) -> dict[int, Question]:
    """퀴즈 문서(01)에서 문항별 A형 보기와 정답을 읽는다."""
    out: dict[int, Question] = {}
    for block in re.split(r"\n(?=### 문항 \d+)", text):
        m = re.match(r"### 문항 (\d+)", block)
        if not m:
            continue
        no = int(m.group(1))
        options = {k: norm(v) for k, v in re.findall(r"^- ([A-D])\. (.+)$", block, re.M)}
        ans = re.search(r"정답:\s*\*\*([A-D])\*\*(?:\s*\(B형:\s*\*\*([A-D])\*\*\))?", block)
        if not ans or set(options) != set(LETTERS):
            raise ReportError(f"정답 문서의 문항 {no}에서 보기 A~D 또는 정답 줄을 찾지 못했습니다")
        a = ans.group(1)
        b = ans.group(2) or LETTERS[3 - LETTERS.index(a)]
        if LETTERS.index(b) != 3 - LETTERS.index(a):
            raise ReportError(f"문항 {no}: B형 정답({b})이 A형 정답({a})을 거꾸로 한 위치와 다릅니다")
        out[no] = Question(no, options, a, b)
    if len(out) != QUESTIONS or set(out) != set(range(1, QUESTIONS + 1)):
        raise ReportError(f"정답 문서에서 문항 1~{QUESTIONS}을 모두 찾지 못했습니다(찾은 문항: {sorted(out)})")
    return out


@dataclass
class SurveyItem:
    no: str
    type: str  # scale | choice | text | long
    title: str
    options: list[str] = field(default_factory=list)


def parse_form_script(text: str) -> tuple[list[SurveyItem], list[dict] | None]:
    """폼 스크립트(05)의 `const SURVEY = [...]`(와 있으면 QUIZ) JSON을 읽는다."""

    def grab(name: str):
        m = re.search(r"const " + name + r" = (\[.*?\n\]);", text, re.S)
        return json.loads(m.group(1)) if m else None

    survey = grab("SURVEY")
    if survey is None:
        raise ReportError("폼 스크립트에서 `const SURVEY = [...]`를 찾지 못했습니다")
    items = [
        SurveyItem(it["no"], it["type"], norm(it["title"]), [norm(o) for o in it.get("options", [])])
        for sec in survey
        for it in sec["items"]
    ]
    return items, grab("QUIZ")


def read_csv(path: Path) -> tuple[list[str], list[list[str]]]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.reader(f))
    if not rows:
        raise ReportError(f"{path.name}: 빈 파일입니다")
    header = [norm(h) for h in rows[0]]
    body = [r + [""] * (len(header) - len(r)) for r in rows[1:] if any(c.strip() for c in r)]
    return header, body


def find_key_col(header: list[str], key_column: str) -> int:
    for i, h in enumerate(header):
        if norm(key_column) in h:
            return i
    raise ReportError(f"머리글에서 짝짓기 열('{key_column}')을 찾지 못했습니다. --key-column으로 지정하세요")


def quiz_cols(header: list[str]) -> dict[int, int]:
    cols: dict[int, int] = {}
    for i, h in enumerate(header):
        m = re.match(r"(\d+)\.\s", h)
        if m and 1 <= int(m.group(1)) <= QUESTIONS and int(m.group(1)) not in cols:
            cols[int(m.group(1))] = i
    missing = sorted(set(range(1, QUESTIONS + 1)) - set(cols))
    if missing:
        raise ReportError(f"퀴즈 문항 열을 찾지 못했습니다: {missing} (머리글이 '1. …'로 시작해야 합니다)")
    return cols


def survey_cols(header: list[str], items: list[SurveyItem]) -> dict[str, int]:
    cols: dict[str, int] = {}
    for it in items:
        for i, h in enumerate(header):
            if h == it.title or h.startswith(it.title):
                cols[it.no] = i
                break
    return cols


def job_col(header: list[str]) -> int | None:
    return next((i for i, h in enumerate(header) if h == "직무"), None)


def score_col(header: list[str]) -> int | None:
    return next((i for i, h in enumerate(header) if h in ("점수", "Score")), None)


# ---------- 채점·짝짓기 ----------


@dataclass
class Response:
    correct: list[int]  # 문항 순서대로 1/0
    job: str = ""
    survey: dict[str, str] = field(default_factory=dict)
    form_score: int | None = None

    @property
    def total(self) -> int:
        return sum(self.correct)


@dataclass
class Sheet:
    responses: dict[str, Response]  # 해시된 코드 → 먼저 낸 응답
    rows: int = 0
    duplicates: int = 0
    no_key: int = 0
    unanswered: int = 0
    unmatched_answers: int = 0
    matched: set[str] = field(default_factory=set)  # 찾은 설문 문항 번호


def is_correct(value: str, q: Question, form: str) -> tuple[int, bool]:
    """(정오, 알아본 답인지). 보기 문장이나 글자(A~D) 모두 받는다."""
    v = norm(value)
    if len(v) == 1 and v.upper() in LETTERS:
        return int(v.upper() == (q.answer_a if form == "A" else q.answer_b)), True
    known = v in set(q.options.values())
    return int(v == q.correct_text), known


def load_sheet(path: Path, form: str, key: dict[int, Question], key_column: str,
               items: list[SurveyItem], salt: bytes) -> Sheet:
    header, body = read_csv(path)
    kc = find_key_col(header, key_column)
    qc = quiz_cols(header)
    jc = job_col(header)
    sc = score_col(header)
    sv = survey_cols(header, items) if items else {}
    sheet = Sheet({}, rows=len(body), matched=set(sv))
    for row in body:
        raw = re.sub(r"\s+", "", row[kc]).lower()
        if not raw:
            sheet.no_key += 1
            continue
        hid = hmac.new(salt, raw.encode("utf-8"), hashlib.sha256).hexdigest()
        del raw
        if hid in sheet.responses:
            sheet.duplicates += 1
            continue
        correct = []
        for n in range(1, QUESTIONS + 1):
            value = row[qc[n]]
            if not norm(value):
                sheet.unanswered += 1
                correct.append(0)
                continue
            ok, known = is_correct(value, key[n], form)
            if not known:
                sheet.unmatched_answers += 1
            correct.append(ok)
        fs = None
        if sc is not None:
            m = re.match(r"\s*(\d+)\s*/\s*\d+", row[sc])
            fs = int(m.group(1)) if m else None
        sheet.responses[hid] = Response(
            correct,
            job=norm(row[jc]) if jc is not None else "",
            survey={no: norm(row[i]) for no, i in sv.items()},
            form_score=fs,
        )
    return sheet


# ---------- 계산 도우미 ----------


def pct(num: float, den: float) -> float | None:
    return num / den * 100 if den else None


def fmt_pct(v: float | None) -> str:
    return "—" if v is None else f"{v:.1f}%"


def fmt_pp(v: float | None) -> str:
    return "—" if v is None else f"{v:+.1f}%p"


def ref_mark(n: int) -> str:
    return " (참고값)" if n < SMALL_N else ""


def scale_values(responses: list[Response], no: str) -> list[int]:
    out = []
    for r in responses:
        v = r.survey.get(no, "")
        if v.isdigit() and 1 <= int(v) <= 5:
            out.append(int(v))
    return out


def gain_row(label: str, pairs: list[tuple[Response, Response]]) -> str:
    n = len(pairs)
    if n < MIN_CELL:
        return f"| {label} | {n} | {MIN_CELL}명 미만 — 따로 보고하지 않음 | | |"
    pre = pct(sum(p.total for p, _ in pairs), n * QUESTIONS)
    post = pct(sum(q.total for _, q in pairs), n * QUESTIONS)
    return f"| {label}{ref_mark(n)} | {n} | {fmt_pct(pre)} | {fmt_pct(post)} | {fmt_pp(post - pre)} |"


# ---------- 리포트 ----------


def build_report(pre: Sheet, post: Sheet, key: dict[int, Question], items: list[SurveyItem],
                 funnel: dict[str, int], warnings: list[str], sources: dict[str, str]) -> str:
    L: list[str] = []
    add = L.append
    kst = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d %H:%M KST")
    paired_ids = [h for h in pre.responses if h in post.responses]
    pairs = [(pre.responses[h], post.responses[h]) for h in paired_ids]
    n = len(pairs)
    only_pre = len(pre.responses) - n
    only_post = len(post.responses) - n

    add("# 「나라면」 파일럿 결과 집계 (자동 생성)")
    add("")
    add(f"- 생성: {kst} · 도구: `scripts/pilot_report.py`")
    add(f"- 입력: 사전 `{sources['pre']}` · 사후 `{sources['post']}` · 정답 `{sources['key']}`"
        + (f" · 설문 `{sources['survey']}`" if sources.get("survey") else " · 설문 정의 없음(설문 미집계)"))
    add("- 참가 코드는 실행마다 새 비밀값으로 해시해 짝짓기에만 썼고, 원래 값은 이 문서에 없다.")
    add(f"- 인원 {SMALL_N}명 미만 값은 **참고값**, 한 칸 {MIN_CELL}명 미만은 따로 보고하지 않는다.")
    add("")
    add("| 구분 | 사전 | 사후 |")
    add("|---|---|---|")
    add(f"| 응답 행 | {pre.rows} | {post.rows} |")
    add(f"| 코드별 응답(먼저 낸 것만) | {len(pre.responses)} | {len(post.responses)} |")
    add(f"| 같은 코드 중복(뺌) | {pre.duplicates} | {post.duplicates} |")
    add(f"| 코드 없음(뺌) | {pre.no_key} | {post.no_key} |")
    add(f"| 짝 없음(짝 분석에서 뺌) | 사전만 {only_pre} | 사후만 {only_post} |")
    add(f"| **짝 지은 인원** | **{n}** | **{n}** |")
    add("")

    # 1. 학습 효과
    add("## 1. 학습 효과 — 사전·사후 정답률 (짝 지은 인원 기준)")
    add("")
    if n == 0:
        add("짝 지은 인원이 없어 계산하지 않았다.")
        pre_rate = post_rate = gain = None
    else:
        pre_rate = pct(sum(p.total for p, _ in pairs), n * QUESTIONS)
        post_rate = pct(sum(q.total for _, q in pairs), n * QUESTIONS)
        gain = post_rate - pre_rate
        met = "달성" if gain >= TARGET_GAIN_PP else "미달"
        add("| 인원 | 사전 정답률 | 사후 정답률 | 향상폭 | 목표 +20%p |")
        add("|---|---|---|---|---|")
        add(f"| {n}{ref_mark(n)} | {fmt_pct(pre_rate)} | {fmt_pct(post_rate)} | {fmt_pp(gain)} | {met} |")
        add("")
        add(f"- 정답률 = 총 정답 수 ÷ (인원 × {QUESTIONS}). 사전 {sum(p.total for p, _ in pairs)}개, "
            f"사후 {sum(q.total for _, q in pairs)}개 / {n * QUESTIONS}개.")
        add("- 해석 주의: 사전·사후 문항이 같아(보기 순서만 다름) 다시 푼 효과가 섞인다.")
        if pre_rate > CEILING:
            add(f"- **천장 효과**: 사전 정답률이 {CEILING:.0f}%를 넘어 +20%p는 구조적으로 어렵다.")
        if n < SMALL_N:
            add(f"- 짝 지은 인원이 {SMALL_N}명 미만이라 참고값으로만 본다.")
    add("")

    # 2. 문항별
    add("## 2. 문항별 정답률과 향상폭 (짝 지은 인원 기준)")
    add("")
    if n:
        add("| 문항 | 사전 | 사후 | 향상폭 |")
        add("|---|---|---|---|")
        for i in range(QUESTIONS):
            a = pct(sum(p.correct[i] for p, _ in pairs), n)
            b = pct(sum(q.correct[i] for _, q in pairs), n)
            add(f"| {i + 1} | {fmt_pct(a)} | {fmt_pct(b)} | {fmt_pp(b - a)} |")
        add("")
        add("문항별 판단 원리는 퀴즈 문서(01)의 \"묻는 원리\"를 함께 본다. 앱 기록의 장면별 최선 선택 실패(SQL ③)와 나란히 놓는다.")
    else:
        add("짝 지은 인원이 없다.")
    add("")

    # 3. 직무·경력
    add("## 3. 직무별·경력별 향상폭")
    add("")
    add("| 구분 | 인원 | 사전 | 사후 | 향상폭 |")
    add("|---|---|---|---|---|")
    groups: dict[str, list] = {}
    for p, q in pairs:
        groups.setdefault("직무: " + (q.job or p.job or "미응답"), []).append((p, q))
    for p, q in pairs:
        groups.setdefault("경력: " + (q.survey.get("1-3") or "미응답"), []).append((p, q))
    for label in sorted(groups):
        add(gain_row(label, groups[label]))
    add("")

    # 4. 완료 여부
    add("## 4. 시나리오를 끝까지 마친 사람과 아닌 사람의 사후 정답률 (설문 1-5)")
    add("")
    done = [(p, q) for p, q in pairs if q.survey.get("1-5", "").startswith(COMPLETED_PREFIX)]
    not_done = [(p, q) for p, q in pairs if q.survey.get("1-5") and not q.survey["1-5"].startswith(COMPLETED_PREFIX)]
    if "1-5" not in post.matched:
        add("설문 1-5 열을 찾지 못해 계산하지 않았다.")
    else:
        add("| 구분 | 인원 | 사전 | 사후 | 향상폭 |")
        add("|---|---|---|---|---|")
        add(gain_row("끝까지 마침", done))
        add(gain_row("중간에 멈춤·시작 못 함", not_done))
        add("")
        add("인원이 적어 두 집단 비교는 참고값으로만 본다(스스로 고른 집단이라 인과로 읽지 않는다).")
    add("")

    # 5. 참여 흐름
    add("## 5. 참여 흐름 (초대 → 사전 퀴즈 → 로그인 → 완료 → 사후 퀴즈·설문)")
    add("")
    steps = [
        ("초대", funnel.get("invited")),
        ("사전 퀴즈 응답", len(pre.responses)),
        ("로그인한 학습자 (SQL ①)", funnel.get("signed_in")),
        ("예시 시나리오 완료 (SQL ①)", funnel.get("completed")),
        ("사후 퀴즈·설문 응답", len(post.responses)),
    ]
    add("| 단계 | 인원 | 앞 단계 대비 | 초대 대비 |")
    add("|---|---|---|---|")
    prev = None
    inv = funnel.get("invited")
    for label, v in steps:
        add(f"| {label} | {'—' if v is None else v} | "
            f"{fmt_pct(pct(v, prev)) if v is not None and prev else '—'} | "
            f"{fmt_pct(pct(v, inv)) if v is not None and inv else '—'} |")
        if v is not None:
            prev = v
    add("")
    si, cp = funnel.get("signed_in"), funnel.get("completed")
    add(f"- 시나리오 완료율(대체 지표) = 완료 ÷ 로그인한 학습자 = {fmt_pct(pct(cp, si)) if si and cp is not None else '— (SQL ① 값 필요)'} (PRD 목표 70% 이상)")
    add(f"- 참여율(주간 활성 대체) = 로그인 ÷ 초대 = {fmt_pct(pct(si, inv)) if inv and si is not None else '— (초대·로그인 수 필요)'} (PRD 목표 40% 이상)")
    add("- 퀴즈 응답과 앱 로그인은 서로 다른 사람 기준(코드 ↔ 계정 연결 없음)이라 단계 사이 비율은 대략값이다.")
    add("")

    # 6. 설문
    add("## 6. 사후 설문")
    add("")
    respondents = list(post.responses.values())
    matched = post.matched
    if not items:
        add("설문 정의(`--survey`)가 없어 집계하지 않았다.")
    else:
        m = len(respondents)
        v31 = scale_values(respondents, "3-1")
        add("### 6-1. G7 가이드 효과 (3-1 \"사용법을 쉽게 익혔다\")")
        add("")
        if v31:
            add(f"- 응답 {len(v31)}명{ref_mark(len(v31))} · 평균 **{sum(v31) / len(v31):.2f}** · "
                f"4점 이상 **{fmt_pct(pct(sum(v >= 4 for v in v31), len(v31)))}**")
        else:
            add("- 3-1 응답 없음 또는 열을 찾지 못함")
        add("- 최소 가이드(첫 실행 흐름·사용법 화면)가 들어간 상태의 값이다. 3-6 헷갈린 단계는 7절에 모았다.")
        add("")
        add("### 6-2. 척도 문항 (1~5)")
        add("")
        add("| 문항 | 응답 | 평균 | 4점 이상 | 비고 |")
        add("|---|---|---|---|---|")
        for it in items:
            if it.type != "scale" or it.no not in matched:
                continue
            vals = scale_values(respondents, it.no)
            if not vals:
                add(f"| {it.no} | 0 | — | — | |")
                continue
            avg = sum(vals) / len(vals)
            note = []
            if it.no in ("2-3", "2-4") and avg < 3:
                note.append("평균 3점 미만 → 8-3과 함께 검수 지적으로")
            if it.no in ("7-1", "7-2"):
                note.append("재방문 대체 지표")
            if it.no in ("6-2", "6-3"):
                note.append("웅찌를 본 사람만")
            if len(vals) < SMALL_N:
                note.append("참고값")
            add(f"| {it.no} | {len(vals)} | {avg:.2f} | {fmt_pct(pct(sum(v >= 4 for v in vals), len(vals)))} | {' · '.join(note)} |")
        add("")
        add("### 6-3. 선택 문항 분포")
        add("")
        for it in items:
            if it.type != "choice" or it.no not in matched:
                continue
            counts: dict[str, int] = {o: 0 for o in it.options}
            for r in respondents:
                v = r.survey.get(it.no, "")
                if v:
                    counts[v] = counts.get(v, 0) + 1
            answered = sum(counts.values())
            parts = [f"{o} {c}명({fmt_pct(pct(c, answered))})" for o, c in counts.items()]
            add(f"- **{it.no}** {it.title} (응답 {answered}명): " + " · ".join(parts))
        add("")
        if "1-5" in matched:
            c = sum(r.survey.get("1-5", "").startswith(COMPLETED_PREFIX) for r in respondents)
            a = sum(bool(r.survey.get("1-5")) for r in respondents)
            add(f"- 완료 자기보고(1-5 \"끝까지 마쳤다\") 비율: {fmt_pct(pct(c, a))} ({c}/{a})")
        if "6-1" in matched:
            c = sum(r.survey.get("6-1") == SEEN_LABEL for r in respondents)
            a = sum(bool(r.survey.get("6-1")) for r in respondents)
            add(f"- 웅찌를 본 비율(6-1): {fmt_pct(pct(c, a))} ({c}/{a})")
        add(f"- 설문 응답 {m}명 기준(짝 여부와 무관, 같은 코드는 먼저 낸 응답만).")
        add("")

    # 7. 주관식
    add("## 7. 주관식 모음 (개선점 재료)")
    add("")
    add("응답 순서와 연결되지 않게 가나다순으로 정렬했다. 이름 등 식별 정보가 있으면 공유 전에 지운다.")
    add("")
    titles = {it.no: it.title for it in items}
    for no in FREE_TEXT_ITEMS:
        if no not in matched:
            continue
        texts = sorted(r.survey[no] for r in respondents if r.survey.get(no))
        add(f"### {no}. {titles.get(no, '')} ({len(texts)}건)")
        add("")
        add("\n".join(f"- {t}" for t in texts) if texts else "- (없음)")
        add("")

    # 8. 확인 필요
    add("## 8. 확인 필요")
    add("")
    if items:
        missing = [it.no for it in items if it.no not in matched]
        if missing:
            warnings.append("사후 CSV에서 찾지 못한 설문 문항: " + ", ".join(missing))
    for label, sh in (("사전", pre), ("사후", post)):
        if sh.unmatched_answers:
            warnings.append(f"{label}: 정답 문서의 보기와 글자가 다른 답 {sh.unmatched_answers}개(오답으로 셈) — 폼 보기 문구가 바뀌었는지 확인")
        if sh.unanswered:
            warnings.append(f"{label}: 빈 답 {sh.unanswered}개(오답으로 셈)")
    mism = sum(1 for r in post.responses.values() if r.form_score is not None and r.form_score != r.total)
    if mism:
        warnings.append(f"사후: 폼 '점수'와 이 도구의 채점이 다른 응답 {mism}건 — 폼 정답 설정과 정답 문서를 대조")
    add("\n".join(f"- {w}" for w in warnings) if warnings else "- 없음")
    add("")
    return "\n".join(L)


# ---------- 실행 ----------


def inside_repo(p: Path) -> bool:
    try:
        p.resolve().relative_to(REPO_ROOT)
        return True
    except ValueError:
        return False


def read_funnel(path: Path | None, args: argparse.Namespace) -> dict[str, int]:
    out: dict[str, int] = {}
    if path:
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            line = line.split("#", 1)[0].strip()
            if not line:
                continue
            m = re.match(r"([^=:]+)[=:]\s*(\d+)$", line)
            if not m or norm(m.group(1)) not in FUNNEL_ALIASES:
                raise ReportError(f"참여 흐름 파일 줄을 읽지 못했습니다: '{line}' (예: 초대=20, 로그인=15, 완료=12)")
            out[FUNNEL_ALIASES[norm(m.group(1))]] = int(m.group(2))
    for k in ("invited", "signed_in", "completed"):
        v = getattr(args, k)
        if v is not None:
            out[k] = v
    return out


def run(argv: list[str] | None = None) -> tuple[str, Path | None]:
    ap = argparse.ArgumentParser(description="파일럿 사전·사후 퀴즈·설문 CSV로 T8.7 지표를 계산한다")
    ap.add_argument("--pre", type=Path, required=True, help="사전 퀴즈 응답 CSV (Google Forms 내보내기)")
    ap.add_argument("--post", type=Path, required=True, help="사후 퀴즈·설문 응답 CSV")
    ap.add_argument("--key", type=Path, required=True, help="정답이 든 퀴즈 문서(01_사전사후퀴즈.md)")
    ap.add_argument("--survey", type=Path, help="설문 정의가 든 폼 스크립트(05_폼만들기.gs)")
    ap.add_argument("--funnel", type=Path, help="참여 흐름 수 파일(줄마다 초대=20 / 로그인=15 / 완료=12)")
    ap.add_argument("--invited", type=int, help="초대한 인원")
    ap.add_argument("--signed-in", dest="signed_in", type=int, help="로그인한 학습자 수(SQL ① signed_in)")
    ap.add_argument("--completed", type=int, help="예시 시나리오 완료 수(SQL ① completed_sample)")
    ap.add_argument("--key-column", default="참가 코드", help="짝짓기 열 머리글에 든 글자(기본: 참가 코드)")
    ap.add_argument("--out", type=Path, help="결과 markdown 경로(저장소 밖). 없으면 화면에 출력")
    args = ap.parse_args(argv)

    for p in (args.pre, args.post, args.funnel, args.out):
        if p is not None and inside_repo(p):
            raise ReportError(f"참가자 자료·결과는 저장소 밖에 두세요(공개 저장소): {p.name}")
    for p in (args.pre, args.post, args.key, args.survey, args.funnel):
        if p is not None and not p.is_file():
            raise ReportError(f"파일이 없습니다: {p}")

    key = parse_key(args.key.read_text(encoding="utf-8-sig"))
    warnings: list[str] = []
    items: list[SurveyItem] = []
    if args.survey:
        items, quiz = parse_form_script(args.survey.read_text(encoding="utf-8-sig"))
        if quiz:
            for i, q in enumerate(quiz[:QUESTIONS], start=1):
                if norm(q["options"][q["answer"]]) != key[i].correct_text:
                    warnings.append(f"문항 {i}: 폼 스크립트의 정답과 정답 문서의 정답이 다르다 — 어느 쪽이 맞는지 확인")
    salt = os.urandom(32)
    pre = load_sheet(args.pre, "A", key, args.key_column, [], salt)
    post = load_sheet(args.post, "B", key, args.key_column, items, salt)
    funnel = read_funnel(args.funnel, args)
    sources = {"pre": args.pre.name, "post": args.post.name, "key": args.key.name,
               "survey": args.survey.name if args.survey else ""}
    report = build_report(pre, post, key, items, funnel, warnings, sources)
    if args.out:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(report + "\n", encoding="utf-8")
    return report, args.out


def main(argv: list[str] | None = None) -> int:
    try:
        report, out = run(argv)
    except ReportError as e:
        print(f"오류: {e}", file=sys.stderr)
        return 2
    if out:
        print(f"결과를 저장했습니다: {out}", file=sys.stderr)
    else:
        sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
        print(report)
    return 0


if __name__ == "__main__":
    sys.exit(main())
