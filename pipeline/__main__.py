"""CLI: python -m pipeline run --event 2025-09-19_월성2호기 --model fake

종료 코드: 0 완료(needs_attention 포함) · 2 설정 오류(호출 안 함) · 3 일일 한도 도달(다음 실행에서 이어서) · 4 AI 호출 실패
· 5 시간 제한으로 중단(다음 실행에서 이어서)
"""
from __future__ import annotations

import argparse
import signal
import sys
from pathlib import Path

from .ai.profiles import ConfigError, fake_router, openrouter_router
from .ai.router import AllProfilesFailed, DailyLimitReached
from .config import DEFAULT_OUT_DIR, JOB_MODES, PROFILES_FILE, load_event
from .run import run_event


def _interrupt(_signum: int, _frame: object) -> None:
    raise KeyboardInterrupt


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline", description="OPIS-EDU 콘텐츠 파이프라인")
    sub = ap.add_subparsers(dest="cmd", required=True)
    run = sub.add_parser("run", help="사건 1건을 parse → structure → author → 검수루프 → provenance까지 처리")
    run.add_argument("--event", required=True, help="index.csv의 폴더명 (예: 2025-09-19_월성2호기)")
    run.add_argument("--model", choices=["fake", "openrouter"], default="fake",
                     help="fake: 결정적 가짜(호출 없음) / openrouter: profiles.json + OPENROUTER_API_KEY")
    run.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR, help="출력 폴더 (기본 pipeline/out, gitignore)")
    run.add_argument("--profiles", type=Path, default=PROFILES_FILE)
    run.add_argument("--modes", default=",".join(JOB_MODES), help="직무 모드 (쉼표 구분)")
    run.add_argument("--max-rounds", type=int, default=3)
    args = ap.parse_args(argv)

    try:
        ref = load_event(args.event)
    except KeyError as e:
        print(f"오류: {e}", file=sys.stderr)
        return 2
    modes = tuple(m for m in args.modes.split(",") if m)
    if any(m not in JOB_MODES for m in modes):
        print(f"오류: 직무 모드는 {JOB_MODES} 중에서 고릅니다", file=sys.stderr)
        return 2

    if args.model == "fake":
        router = fake_router()
    else:
        state = args.out / "_state"
        try:
            router = openrouter_router(state, args.out / ref.id / "_cache" / "calls.jsonl", args.profiles)
        except ConfigError as e:
            print(f"설정 오류: {e}", file=sys.stderr)
            return 2

    # 시간 제한(워크플로의 timeout)이 보내는 SIGTERM도 Ctrl+C처럼 받아, run_event가 요약 파일을 쓰고 끝나게 한다
    signal.signal(signal.SIGTERM, _interrupt)
    try:
        s = run_event(ref.id, router, args.out, job_modes=modes, max_rounds=args.max_rounds, ref=ref)
    except KeyboardInterrupt:
        print("시간 제한으로 중단했습니다. 응답은 캐시에 저장됐으니 다음 실행에서 이어서 처리합니다.", file=sys.stderr)
        return 5
    except DailyLimitReached as e:
        print(f"일일 한도 도달: {e}. 응답은 캐시에 저장됐으니 다음 실행에서 이어서 처리합니다.", file=sys.stderr)
        return 3
    except AllProfilesFailed as e:
        print(f"AI 호출 실패: {e}", file=sys.stderr)
        return 4
    print(f"[{s.event_id}] 구조화: {s.structure_status} · 시나리오: {s.scenarios} · 호출 {s.calls}회(캐시 {s.cached_calls}회)")
    for err in s.errors:
        print(f"  주의: {err}", file=sys.stderr)
    print(f"출력: {s.out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
