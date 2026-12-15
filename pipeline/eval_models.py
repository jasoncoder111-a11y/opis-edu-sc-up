"""평가 모델 후보 시험 (T2.5): 같은 평가 입력을 모델마다 보내 응답 여부·형식·점수·시간을 본다.

사용: python -m pipeline.eval_models --models a:free,b:free [--event 2025-09-19_월성2호기]
키: OPENROUTER_API_KEY. 호출 수는 모델당 2회(구조화 평가 1 + 시나리오 평가 1), 형식 오류 시 재요청 없음.

평가 입력은 가짜 모델로 파이프라인을 한 번 돌려 얻는다 (실제 평가 프롬프트·원문·루브릭 그대로, 초안만 결정적 가짜).
초안이 같으니 모델 사이의 점수·지적 수를 나란히 비교할 수 있다. 일일 예산 기록(ledger)과 응답 캐시는 쓰지 않는다.
무료 대체 모델이 실제로 응답하는지는 호출해 봐야 안다 (run 49212593834: 대체 평가 모델이 4번 모두 429).
"""
from __future__ import annotations

import argparse
import os
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

from .ai.fake import FakeGenerator
from .ai.openai_compat import OpenAICompatibleGenerator
from .ai.port import GenerateRequest, Result, TextGenerator
from .ai.router import Profile, Router, parse_json_object
from .run import run_event
from .schemas import Evaluation


class _Recording(FakeGenerator):
    def __init__(self, model: str) -> None:
        super().__init__(model)
        self.seen: list[GenerateRequest] = []

    def generate(self, req: GenerateRequest) -> Result:
        self.seen.append(req)
        return super().generate(req)


def evaluation_requests(event_id: str) -> list[GenerateRequest]:
    """실제 평가 요청 2건: 구조화 1회차, 첫 직무 시나리오 1회차."""
    ev = _Recording("fake/evaluator-v1")
    router = Router(profiles=[Profile("g", ("generate",), "fake/generator-v1", 1, FakeGenerator("fake/generator-v1")),
                              Profile("e", ("evaluate",), ev.model, 1, ev)], sleep=lambda _s: None)
    with tempfile.TemporaryDirectory() as tmp:
        run_event(event_id, router, Path(tmp), job_modes=("operator",), max_rounds=1)
    picked: dict[str, GenerateRequest] = {}
    for r in ev.seen:
        picked.setdefault(str(r.payload.get("kind")), r)
    return list(picked.values())


def try_model(gen: TextGenerator, req: GenerateRequest) -> dict[str, Any]:
    """한 번 호출해 본다. 재시도·대체 없음 (후보가 그대로 쓸 만한지 보려는 것)."""
    started = time.monotonic()
    res = gen.generate(req)
    out: dict[str, Any] = {"kind": req.payload.get("kind"), "seconds": round(time.monotonic() - started, 1)}
    if not res.ok:
        return {**out, "ok": False, "error": f"{res.code} {res.message}"}
    try:
        ev = Evaluation.model_validate(parse_json_object(res.value.text))
    except (ValueError, TypeError) as e:
        return {**out, "ok": False, "error": f"형식 오류: {type(e).__name__}", "finish": res.value.finish_reason}
    rubric = set(req.payload.get("rubric") or {})
    missing = sorted(rubric - set(ev.scores))
    return {**out, "ok": not missing, "scores": ev.scores, "issues": len(ev.issues), "finish": res.value.finish_reason,
            **({"error": f"루브릭 항목 누락: {', '.join(missing)}"} if missing else {})}


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.eval_models", description="평가 모델 후보 시험")
    ap.add_argument("--models", required=True, help="쉼표 구분 모델 ID")
    ap.add_argument("--event", default="2025-09-19_월성2호기")
    args = ap.parse_args(argv)
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not key:
        print("환경변수 OPENROUTER_API_KEY가 비어 있습니다. 호출하지 않고 종료합니다.", file=sys.stderr)
        return 2
    reqs = evaluation_requests(args.event)
    print(f"[{args.event}] 평가 입력 {len(reqs)}건: " + ", ".join(f"{r.payload.get('kind')} {len(r.prompt):,}자" for r in reqs), flush=True)
    code = 0
    for model in [m.strip() for m in args.models.split(",") if m.strip()]:
        gen = OpenAICompatibleGenerator(model=model, api_key=key)
        for req in reqs:
            r = try_model(gen, req)
            if r["ok"]:
                print(f"  {model} · {r['kind']}: 성공 {r['seconds']}초 · 점수 {r['scores']} · 지적 {r['issues']}건 · 종료 {r['finish']}", flush=True)
            else:
                code = 4
                print(f"  {model} · {r['kind']}: 실패 {r['seconds']}초 · {r['error']}", flush=True)
    return code


if __name__ == "__main__":
    raise SystemExit(main())
