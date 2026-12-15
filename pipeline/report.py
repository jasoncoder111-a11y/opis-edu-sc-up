"""실행 결과 진단 요약 (생성 본문은 출력하지 않음).

사용: python -m pipeline.report pipeline/out/<사건ID>
검수 반복별 모델·규칙 위반·점수와 호출 오류만 출력한다. Actions 로그에서 품질을 확인하는 용도.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path


def _load(path: Path) -> object:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def summarize(out: Path, feedback_chars: int = 200) -> list[str]:
    lines: list[str] = []
    run = _load(out / "run.json") or {}
    lines.append(f"사건: {run.get('event_id')} · 구조화: {run.get('structure_status')} · 시나리오: {run.get('scenarios')}")
    for err in run.get("errors", []):
        lines.append(f"오류: {err}")
    if run.get("selected_rounds"):
        lines.append(f"미달 항목에 남긴 초안(가장 나았던 회차): {run.get('selected_rounds')}")
    calls = run.get("call_log", [])
    if calls:
        lines.append(f"AI 호출: {run.get('calls')}회 (캐시 {run.get('cached_calls')}회)")
    for c in calls:
        if c.get("error") or c.get("ok") is False:  # CallLog: ok=False, code=rate_limit|timeout|...
            # 작업 이름(task)을 함께 보여 준다: 이름이 없으면 어느 단계의 평가인지 알 수 없어
            # 시나리오 평가의 일시 오류를 구조화 평가 실패로 오인했다 (run 49441113126)
            detail = str(c.get("error") or c.get("code"))
            if c.get("message"):
                detail += f" ({c['message']})"
            took = f" · {c['seconds']:.0f}초" if c.get("seconds") else ""
            lines.append(f"호출 오류: {c.get('purpose')} {c.get('task') or '-'} {c.get('profile')} {c.get('model')}: {detail[:200]}{took}")
    # finish_reason이 stop이 아니면 응답이 중간에 끊긴 것 (장면·선택지가 모자란 원인 판별)
    cut = [c for c in calls if c.get("ok") is not False and (c.get("finish_reason") or "stop") != "stop"]
    for c in cut:
        lines.append(f"응답 잘림: {c.get('task')} {c.get('model')} finish_reason={c.get('finish_reason')}")
    if calls:
        reasons = sorted({(c.get("finish_reason") or "(없음)") for c in calls if c.get("ok") is not False})
        lines.append(f"응답 종료 사유: {', '.join(reasons)}")
    timed = [c for c in calls if c.get("seconds")]
    if timed:  # 실행이 시간 제한에 걸릴 때 어디서 시간이 가는지 본다
        slow = max(timed, key=lambda c: c["seconds"])
        by_task: dict[str, float] = {}
        for c in timed:
            by_task[c.get("task")] = by_task.get(c.get("task"), 0.0) + c["seconds"]
        parts = ", ".join(f"{k} {v / 60:.1f}분" for k, v in sorted(by_task.items(), key=lambda x: -x[1]))
        lines.append(f"AI 응답 시간: 합계 {sum(c['seconds'] for c in timed) / 60:.1f}분 ({parts})"
                     f" · 가장 느린 호출 {slow.get('task')} {slow.get('model')} {slow['seconds']:.0f}초")
    for r in _load(out / "qa_runs.json") or []:
        mark = "통과" if r.get("passed") else "미통과"
        problems = r.get("rule_problems") or []
        if r.get("evaluator_model") or not problems:
            ev = f"평가 {r.get('evaluator_model')} · 점수 {r.get('scores')}"
        elif any(str(p).startswith("평가 불가") for p in problems):
            ev = "평가 실패(모든 평가 프로필 실패)"
        else:  # 규칙 검사를 통과하지 못한 회차는 LLM 평가를 생략한다 (qa/loop.py 설계)
            ev = "평가 생략(규칙 미통과)"
        lines.append(
            f"[{r.get('target_type')} {r.get('target_id')} #{r.get('iteration')}] {mark}"
            f" · 생성 {r.get('generator_model')} · {ev}"
        )
        for p in r.get("normalized", [])[:5]:
            lines.append(f"    보정: {str(p)[:160]}")
        if len(r.get("normalized", [])) > 5:
            lines.append(f"    보정: … 외 {len(r['normalized']) - 5}건")
        for p in r.get("rule_problems", [])[:10]:
            lines.append(f"    규칙: {str(p)[:200]}")
        for p in r.get("warnings", [])[:5]:
            lines.append(f"    경고: {str(p)[:200]}")
        if len(r.get("warnings", [])) > 5:
            lines.append(f"    경고: … 외 {len(r['warnings']) - 5}건")
        if r.get("feedback"):
            lines.append(f"    평가 요지: {str(r['feedback'])[:feedback_chars]}")
    invalid = sorted(p.name for p in (out / "scenarios").glob("*.invalid.json")) if (out / "scenarios").exists() else []
    if invalid:
        lines.append(f"스키마 불일치 파일: {invalid}")
    return lines


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if not args:
        print("사용: python -m pipeline.report <출력 폴더>", file=sys.stderr)
        return 2
    print("\n".join(summarize(Path(args[0]))))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
