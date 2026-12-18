"""scripts/pilot_report.py — 가짜 정답 문서·폼 스크립트·응답 CSV로만 확인한다(실제 참가자 자료 없음)."""

from __future__ import annotations

import csv
import importlib.util
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
_spec = importlib.util.spec_from_file_location("pilot_report", ROOT / "scripts" / "pilot_report.py")
pr = importlib.util.module_from_spec(_spec)
assert _spec.loader
sys.modules["pilot_report"] = pr  # dataclass가 모듈을 찾을 수 있게
_spec.loader.exec_module(pr)

# 가짜 문항: 보기 문장은 "Qn-A" 같은 자리표시. A형 정답은 문항마다 다르게.
ANSWERS_A = "CADBCA"
CODE_COL = "참가 코드 (숫자 4자리)"


def opt(n: int, letter: str) -> str:
    return f"가짜 문항 {n}의 보기 {letter}"


def key_md(answers: str = ANSWERS_A, b_override: dict[int, str] | None = None) -> str:
    parts = ["# 가짜 퀴즈", ""]
    for n, a in enumerate(answers, start=1):
        b = "ABCD"[3 - "ABCD".index(a)]
        if b_override and n in b_override:
            b = b_override[n]
        parts += [f"### 문항 {n}", "가짜 지문", ""]
        parts += [f"- {x}. {opt(n, x)}" for x in "ABCD"]
        parts += ["", f"정답: **{a}** (B형: **{b}**)", ""]
    return "\n".join(parts)


SURVEY = [
    {"title": "1. 기본", "help": "", "items": [
        {"no": "1-3", "type": "choice", "title": "가짜 경력", "options": ["짧음", "김"], "required": True},
        {"no": "1-5", "type": "choice", "title": "가짜 완료 여부", "options": ["끝까지 마쳤다", "중간에 멈췄다"], "required": True},
    ]},
    {"title": "3. 편의", "help": "", "items": [
        {"no": "3-1", "type": "scale", "title": "가짜 사용법 문항.", "options": [], "required": True},
        {"no": "3-6", "type": "text", "title": "가짜 헷갈린 단계?", "options": [], "required": False},
    ]},
    {"title": "7. 의향", "help": "", "items": [
        {"no": "7-2", "type": "scale", "title": "가짜 주 2회 문항.", "options": [], "required": True},
    ]},
]


def form_script(answers: str = ANSWERS_A) -> str:
    quiz = [{"text": "가짜", "options": [opt(n, x) for x in "ABCD"], "answer": "ABCD".index(a), "feedback": ""}
            for n, a in enumerate(answers, start=1)]
    return (
        "const INTRO = \"가짜\";\n"
        f"const QUIZ = {json.dumps(quiz, ensure_ascii=False, indent=2)};\n"
        f"const SURVEY = {json.dumps(SURVEY, ensure_ascii=False, indent=2)};\n\n"
        "function createPilotForms() {}\n"
    )


def quiz_header() -> list[str]:
    return [f"{n}. 가짜 지문 {n}" for n in range(1, 7)]


def answers_for(n_correct: int) -> list[str]:
    """앞에서부터 n_correct개 문항을 맞힌 답(보기 문장)."""
    out = []
    for i, a in enumerate(ANSWERS_A, start=1):
        wrong = next(x for x in "ABCD" if x != a)
        out.append(opt(i, a if i <= n_correct else wrong))
    return out


def write_csv(path: Path, header: list[str], rows: list[list[str]]) -> Path:
    with path.open("w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    return path


def pre_csv(tmp: Path, people: list[tuple[str, str, int]]) -> Path:
    header = ["타임스탬프", CODE_COL, "직무", *quiz_header()]
    rows = [["2026. 12. 19", code, job, *answers_for(k)] for code, job, k in people]
    return write_csv(tmp / "pre.csv", header, rows)


def post_csv(tmp: Path, people: list[tuple], score: bool = True) -> Path:
    """people: (code, job, n_correct, 경력, 완료, 3-1, 3-6, 7-2)"""
    header = ["타임스탬프", *(["점수"] if score else []), CODE_COL, "직무", *quiz_header(),
              "가짜 경력", "가짜 완료 여부", "가짜 사용법 문항.", "가짜 헷갈린 단계?", "가짜 주 2회 문항."]
    rows = []
    for code, job, k, career, done, s31, t36, s72 in people:
        rows.append(["2026. 12. 20", *([f"{k} / 6"] if score else []), code, job, *answers_for(k),
                     career, done, str(s31), t36, str(s72)])
    return write_csv(tmp / "post.csv", header, rows)


@pytest.fixture
def files(tmp_path: Path) -> dict[str, Path]:
    key = tmp_path / "key.md"
    key.write_text(key_md(), encoding="utf-8")
    gs = tmp_path / "form.gs"
    gs.write_text(form_script(), encoding="utf-8")
    return {"key": key, "gs": gs}


def run(files: dict[str, Path], pre: Path, post: Path, *extra: str) -> str:
    report, _ = pr.run(["--pre", str(pre), "--post", str(post), "--key", str(files["key"]),
                        "--survey", str(files["gs"]), *extra])
    return report


def test_parse_key_reads_options_and_b_form():
    key = pr.parse_key(key_md())
    assert key[1].correct_text == opt(1, "C")
    assert key[1].answer_b == "B"
    assert key[6].answer_b == "D"


def test_parse_key_rejects_inconsistent_b_form():
    with pytest.raises(pr.ReportError, match="B형 정답"):
        pr.parse_key(key_md(b_override={2: "A"}))


def test_parse_key_rejects_missing_question():
    with pytest.raises(pr.ReportError, match="문항 1~6"):
        pr.parse_key(key_md(answers="CADBC"))


def test_paired_rates_gain_and_per_question(tmp_path, files):
    # 3명 짝: 사전 2·3·1개 = 6/18 = 33.3%, 사후 5·6·4개 = 15/18 = 83.3%, +50.0%p
    pre = pre_csv(tmp_path, [("1111", "정비", 2), ("2222", "운전", 3), ("3333", "정비", 1)])
    post = post_csv(tmp_path, [
        ("1111", "정비", 5, "짧음", "끝까지 마쳤다", 4, "", 5),
        ("2222", "운전", 6, "김", "끝까지 마쳤다", 5, "", 3),
        ("3333", "정비", 4, "짧음", "중간에 멈췄다", 2, "", 4),
    ])
    out = run(files, pre, post)
    assert "| 3 (참고값) | 33.3% | 83.3% | +50.0%p | 달성 |" in out
    # 문항 1: 사전 3명 중 2명(1개 맞힌 사람도 1번은 맞힘) → 3/3, 문항 6: 사전 0 → 사후 1/3
    assert "| 1 | 100.0% | 100.0% | +0.0%p |" in out
    assert "| 6 | 0.0% | 33.3% | +33.3%p |" in out
    # 직무 칸 3명 미만은 따로 보고하지 않음
    assert "| 직무: 정비 | 2 | 3명 미만 — 따로 보고하지 않음 | | |" in out
    # 3-1 평균 (4+5+2)/3, 4점 이상 2/3
    assert "평균 **3.67**" in out and "4점 이상 **66.7%**" in out
    assert "| 7-2 | 3 | 4.00 | 66.7% | 재방문 대체 지표 · 참고값 |" in out


def test_raw_codes_never_printed(tmp_path, files):
    pre = pre_csv(tmp_path, [("9137", "정비", 2), ("4821", "운전", 3)])
    post = post_csv(tmp_path, [("9137", "정비", 5, "짧음", "끝까지 마쳤다", 4, "", 5)])
    out = run(files, pre, post)
    assert "9137" not in out and "4821" not in out


def test_duplicates_keep_first_and_unpaired_counted(tmp_path, files):
    pre = pre_csv(tmp_path, [("1111", "정비", 1), ("1111", "정비", 6), ("2222", "운전", 0), (" ", "운전", 0)])
    post = post_csv(tmp_path, [
        ("1111", "정비", 6, "짧음", "끝까지 마쳤다", 5, "", 5),
        ("5555", "정비", 6, "짧음", "끝까지 마쳤다", 5, "", 5),
    ])
    out = run(files, pre, post)
    assert "| 같은 코드 중복(뺌) | 1 | 0 |" in out
    assert "| 코드 없음(뺌) | 1 | 0 |" in out
    assert "| 짝 없음(짝 분석에서 뺌) | 사전만 1 | 사후만 1 |" in out
    # 먼저 낸 사전 응답(1개)만 씀 → 16.7% → 100.0%
    assert "| 1 (참고값) | 16.7% | 100.0% | +83.3%p | 달성 |" in out


def test_letter_answers_use_form_specific_order(tmp_path, files):
    header = ["타임스탬프", CODE_COL, "직무", *quiz_header()]
    pre = write_csv(tmp_path / "pre.csv", header, [["t", "1111", "정비", *ANSWERS_A]])
    b_answers = "".join("ABCD"[3 - "ABCD".index(a)] for a in ANSWERS_A)
    post = write_csv(tmp_path / "post.csv", header, [["t", "1111", "정비", *b_answers]])
    out = run(files, pre, post)
    assert "| 1 (참고값) | 100.0% | 100.0% | +0.0%p | 미달 |" in out


def test_ceiling_and_unknown_answer_warnings(tmp_path, files):
    pre = pre_csv(tmp_path, [("1111", "정비", 6)])
    header = ["타임스탬프", "점수", CODE_COL, "직무", *quiz_header()]
    post = write_csv(tmp_path / "post.csv", header,
                     [["t", "6 / 6", "1111", "정비", *answers_for(5)[:5], "폼에서 바뀐 보기"]])
    out = run(files, pre, post)
    assert "천장 효과" in out
    assert "글자가 다른 답 1개" in out
    assert "폼 '점수'와 이 도구의 채점이 다른 응답 1건" in out
    assert "찾지 못한 설문 문항: 1-3, 1-5, 3-1, 3-6, 7-2" in out


def test_form_script_key_mismatch_warns(tmp_path, files):
    files["gs"].write_text(form_script(answers="AADBCA"), encoding="utf-8")
    pre = pre_csv(tmp_path, [("1111", "정비", 1)])
    post = post_csv(tmp_path, [("1111", "정비", 1, "짧음", "끝까지 마쳤다", 3, "", 3)])
    assert "문항 1: 폼 스크립트의 정답과 정답 문서의 정답이 다르다" in run(files, pre, post)


def test_funnel_file_and_cli_override(tmp_path, files):
    pre = pre_csv(tmp_path, [("1111", "정비", 1), ("2222", "정비", 1)])
    post = post_csv(tmp_path, [("1111", "정비", 3, "짧음", "끝까지 마쳤다", 4, "", 4)])
    funnel = tmp_path / "funnel.txt"
    funnel.write_text("# SQL ① 결과\n초대=20\n로그인: 10\n완료=8\n", encoding="utf-8")
    out = run(files, pre, post, "--funnel", str(funnel), "--completed", "5")
    assert "| 초대 | 20 | — | 100.0% |" in out
    assert "| 사전 퀴즈 응답 | 2 | 10.0% | 10.0% |" in out
    assert "| 예시 시나리오 완료 (SQL ①) | 5 | 50.0% | 25.0% |" in out
    assert "완료 ÷ 로그인한 학습자 = 50.0%" in out
    assert "로그인 ÷ 초대 = 50.0%" in out


def test_free_text_sorted_and_completion_groups(tmp_path, files):
    people = [(f"10{i:02d}", "정비", 3, "짧음", "끝까지 마쳤다" if i < 3 else "중간에 멈췄다", 4,
               ["다 단계", "가 단계", "", "나 단계"][i], 4) for i in range(4)]
    pre = pre_csv(tmp_path, [(c, j, 1) for c, j, *_ in people])
    post = post_csv(tmp_path, people)
    out = run(files, pre, post)
    assert "### 3-6. 가짜 헷갈린 단계? (3건)\n\n- 가 단계\n- 나 단계\n- 다 단계" in out
    assert "| 끝까지 마침 (참고값) | 3 | 16.7% | 50.0% | +33.3%p |" in out
    assert "| 중간에 멈춤·시작 못 함 | 1 | 3명 미만" in out
    assert "끝까지 마쳤다 3명(75.0%)" in out


def test_refuses_participant_files_inside_repo(tmp_path, files):
    pre = pre_csv(tmp_path, [("1111", "정비", 1)])
    post = post_csv(tmp_path, [("1111", "정비", 1, "짧음", "끝까지 마쳤다", 3, "", 3)])
    with pytest.raises(pr.ReportError, match="저장소 밖"):
        run(files, pre, post, "--out", str(ROOT / "pilot_out.md"))
    assert not (ROOT / "pilot_out.md").exists()


def test_writes_out_file_and_main_exit_codes(tmp_path, files, capsys):
    pre = pre_csv(tmp_path, [("1111", "정비", 1)])
    post = post_csv(tmp_path, [("1111", "정비", 1, "짧음", "끝까지 마쳤다", 3, "", 3)])
    out = tmp_path / "결과" / "집계.md"
    code = pr.main(["--pre", str(pre), "--post", str(post), "--key", str(files["key"]), "--out", str(out)])
    assert code == 0 and out.read_text(encoding="utf-8").startswith("# 「나라면」 파일럿 결과 집계")
    assert "설문 정의 없음" in out.read_text(encoding="utf-8")
    assert pr.main(["--pre", str(tmp_path / "없음.csv"), "--post", str(post), "--key", str(files["key"])]) == 2
    assert "파일이 없습니다" in capsys.readouterr().err
