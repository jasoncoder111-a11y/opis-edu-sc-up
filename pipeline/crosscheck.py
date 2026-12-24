"""AI 교차 검수 도구 (T7.3, docs/15_AI교차검수.md). AI 호출·DB 쓰기 없음.

작성·수정한 AI가 아닌 다른 AI가 시나리오를 원문과 대조한 결과(content/crosscheck/<사건>.json)를 만들 때 쓰고, 그 결과를 검사한다.

사용 (저장소 폴더에서):
  python -m pipeline.crosscheck page <사건> [investigation|grade] [쪽|쪽-쪽] [--png]   원문 쪽 글자·그림
  python -m pipeline.crosscheck blobs <사건> …                                        검수할 파일의 지문(git blob)
  python -m pipeline.crosscheck check [사건 …]                                        결과 검사 (오류가 있으면 종료 코드 1)

검사: 빠진 장면·선택지, 인용한 쪽에 없는 문장, 검수 뒤 바뀐 시나리오 파일, 지적과 맞지 않는 판정.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import unicodedata
from pathlib import Path
from typing import Any

from .config import JOB_MODES, REPO_ROOT, load_event
from .grounding import PageIndex, evidence_found
from .parse import parse_event

AUTHORED_DIR = REPO_ROOT / "content" / "authored"
RESULT_DIR = REPO_ROOT / "content" / "crosscheck"
PNG_DIR = REPO_ROOT / "pipeline" / "out" / "crosscheck"
PASS, FIX, ASK = "통과", "수정 필요", "사람 확인 필요"
VERDICTS = (PASS, FIX, ASK)
SERIOUS = ("높음", "보통")
MIN_QUOTE = 10  # 공백을 뺀 인용문 최소 글자 수
VENDORS = {"anthropic": ("anthropic", "claude"), "openai": ("openai", "gpt"), "google": ("google", "gemini"), "xai": ("xai", "grok")}


def scenario_file(event: str, mode: str) -> Path:
    return AUTHORED_DIR / event / "scenarios" / f"{mode}.json"


def blob(event: str, mode: str) -> str:
    """git이 저장하는 내용의 지문. 줄바꿈 설정이 다른 컴퓨터에서도 같다."""
    r = subprocess.run(["git", "hash-object", str(scenario_file(event, mode))], cwd=REPO_ROOT, capture_output=True, text=True, check=True)
    return r.stdout.strip()


def vendors(model: str) -> set[str]:
    """모델 이름에 들어 있는 회사들 (모르는 이름이면 빈 집합)"""
    return {v for v, words in VENDORS.items() if any(w in model.lower() for w in words)}


def reviewer_models(event: str) -> dict[str, str]:
    """직무별 검수 모델. 한 직무만 다른 AI가 다시 검수했으면 그 항목의 model이 파일 맨 위 model보다 우선한다."""
    data = json.loads((RESULT_DIR / f"{event}.json").read_text(encoding="utf-8"))
    return {str(s.get("mode")): str(s.get("model") or data.get("model") or "") for s in data["scenarios"]}


def choice_problems(where: str, choice: dict[str, Any], got: dict[str, Any] | None, index: PageIndex) -> list[str]:
    if got is None:
        return [f"{where}: 선택지 누락"]
    out = [] if str(got.get("reason") or "").strip() else [f"{where}: 판단 이유 없음"]
    quote = str(got.get("quote") or "")
    if len("".join(quote.split())) < MIN_QUOTE:
        out.append(f"{where}: 인용문이 없거나 너무 짧음")
    elif not got.get("fromImage") and not evidence_found(quote, [(str(got.get("document")), got.get("page") or 0)], index):
        out.append(f"{where}: {got.get('document')} {got.get('page')}쪽에 없는 인용문 '{quote[:40]}'")
    return out


def scenario_problems(mode: str, draft: dict[str, Any], result: dict[str, Any] | None, current_blob: str, index: PageIndex) -> list[str]:
    if result is None:
        return [f"{mode}: 결과 없음"]
    out: list[str] = []
    if result.get("blob") != current_blob:
        out.append(f"{mode}: 검수한 파일과 지금 파일이 다름 → 다시 검수")
    verdict = result.get("verdict")
    if verdict not in VERDICTS:
        out.append(f"{mode}: 판정 값이 잘못됨 {verdict!r}")
    scenes = {s.get("id"): s for s in result.get("scenes") or []}
    issues: list[dict[str, Any]] = []
    for scene in draft["scenes"]:
        got = scenes.get(scene["id"])
        if got is None:
            out.append(f"{mode} {scene['id']}: 장면 누락")
            continue
        issues += got.get("issues") or []
        choices = {c.get("id"): c for c in got.get("choices") or []}
        for c in scene["choices"]:
            out += choice_problems(f"{mode} {scene['id']}/{c['id']}", c, choices.get(c["id"]), index)
    out += [f"{mode}: 지적 형식 오류 {str(i)[:60]}" for i in issues
            if i.get("severity") not in (*SERIOUS, "낮음") or not i.get("problem")]
    serious = any(i.get("severity") in SERIOUS for i in issues)
    if verdict == PASS and serious:
        out.append(f"{mode}: 높음·보통 지적이 있는데 통과")
    if verdict in (FIX, ASK) and not serious:
        out.append(f"{mode}: 통과가 아닌데 높음·보통 지적이 없음")
    return out


def check_event(event: str) -> tuple[dict[str, str], list[str]]:
    """(직무별 판정, 오류 목록)"""
    try:
        data = json.loads((RESULT_DIR / f"{event}.json").read_text(encoding="utf-8"))
        results = {s.get("mode"): s for s in data["scenarios"]}
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
        return {}, [f"결과 파일을 읽을 수 없음: {type(e).__name__} {e}"]
    index = PageIndex(parse_event(load_event(event)))
    problems = [] if str(data.get("model") or "").strip() else ["검수한 모델 이름(model)이 없음"]
    for mode in JOB_MODES:
        draft = json.loads(scenario_file(event, mode).read_text(encoding="utf-8"))
        problems += scenario_problems(mode, draft, results.get(mode), blob(event, mode), index)
    return {m: str(results[m].get("verdict")) for m in JOB_MODES if m in results}, problems


def cmd_check(events: list[str]) -> int:
    events = events or sorted(unicodedata.normalize("NFC", p.stem) for p in RESULT_DIR.glob("*.json"))
    count = dict.fromkeys(VERDICTS, 0)
    errors = 0
    for event in events:
        verdicts, problems = check_event(event)
        errors += len(problems)
        for v in verdicts.values():
            if v in count:
                count[v] += 1
        print(f"{'오류' if problems else '정상'} {event} | " + ", ".join(f"{m}={v}" for m, v in verdicts.items()))
        for p in problems:
            print("   -", p)
    print("합계: " + ", ".join(f"{k} {v}" for k, v in count.items()) + f" · 사건 {len(events)}건 · 오류 {errors}건")
    return 1 if errors else 0


def cmd_page(event: str, kind: str | None, pages: str | None, png: bool) -> int:
    ref = load_event(event)
    parsed = parse_event(ref)
    if not pages:
        for d in parsed.documents:
            if kind in (None, d.kind):
                few = [p.page for p in d.pages if len(p.text.strip()) < 80]
                print(f"{d.kind}: {d.page_count}쪽. 글자가 거의 없어 그림으로 볼 쪽: {few or '없음'}")
        return 0
    first, _, last = pages.partition("-")
    wanted = range(int(first), int(last or first) + 1)
    if png:
        import pymupdf

        PNG_DIR.mkdir(parents=True, exist_ok=True)
        with pymupdf.open(dict(ref.documents)[kind]) as doc:  # type: ignore[index]
            for n in wanted:
                out = PNG_DIR / f"{event}_{kind}_{n}.png"
                doc[n - 1].get_pixmap(dpi=150).save(out)
                print(out)
        return 0
    for n in wanted:
        print(f"\n===== {kind} {n}쪽 =====\n{parsed.page_text(kind, n) or '(없는 쪽이거나 글자 없음)'}")  # type: ignore[arg-type]
    return 0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="AI 교차 검수 도구")
    sub = ap.add_subparsers(dest="cmd", required=True)
    pg = sub.add_parser("page")
    pg.add_argument("event")
    pg.add_argument("kind", nargs="?", choices=["investigation", "grade"])
    pg.add_argument("pages", nargs="?")
    pg.add_argument("--png", action="store_true")
    for name in ("blobs", "check"):
        sub.add_parser(name).add_argument("events", nargs="*")
    a = ap.parse_args([unicodedata.normalize("NFC", x) for x in (sys.argv[1:] if argv is None else argv)])  # 맥 파일 이름 대비
    if a.cmd == "page":
        return cmd_page(a.event, a.kind, a.pages, a.png)
    if a.cmd == "blobs":
        for e in a.events:
            for m in JOB_MODES:
                print(e, m, blob(e, m))
        return 0
    return cmd_check(a.events)


if __name__ == "__main__":
    sys.exit(main())
