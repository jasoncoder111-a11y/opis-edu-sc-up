"""T2.7 임베딩 품질 테스트: 한국어 질의 20개의 상위 5개 적중률을 모델별로 잰다 (04_TRD 7절).

사용: python -m pipeline.embed_eval [--models fake]
      OPENROUTER_API_KEY=... python -m pipeline.embed_eval --models nvidia/nemotron-3.5-embed-1b:free,baai/bge-m3

DB를 쓰지 않는다: 청크와 질의를 임베딩해 메모리에서 코사인 유사도로 순위를 매긴다.
'keyword'는 임베딩 없이 글자 2개 묶음 겹침으로 찾는 기준선이다 (임베딩이 이보다 못하면 쓸 이유가 없다).
호출 수: 모델당 청크 묶음(32개씩) + 질의 1회 — 월성2 기준 4회.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path
from typing import Any

from .ai.embed import EmbedError, Embedder, FakeEmbedder, OpenAICompatibleEmbedder
from .ai.openai_compat import DEFAULT_BASE_URL
from .chunk import Chunk, chunk_event, embed_text
from .config import PIPELINE_DIR, load_event
from .parse import parse_event

QUERIES_FILE = PIPELINE_DIR / "embed_queries.json"
TOP_K = 5


def load_queries(path: Path = QUERIES_FILE) -> dict[str, Any]:
    return json.loads(path.read_text(encoding="utf-8"))


def top_pages(query_vec: list[float], chunk_vecs: list[list[float]], chunks: list[Chunk], k: int = TOP_K) -> list[tuple[str, int]]:
    """코사인 유사도(정규화된 벡터의 내적) 상위 k개 청크의 (문서, 쪽)."""
    scored = sorted(range(len(chunks)), key=lambda i: -sum(a * b for a, b in zip(query_vec, chunk_vecs[i])))
    return [(chunks[i].document, chunks[i].page) for i in scored[:k]]


def evaluate(embedder: Embedder, chunks: list[Chunk], queries: list[dict[str, Any]], k: int = TOP_K) -> dict[str, Any]:
    chunk_vecs = embedder.embed([embed_text(c) for c in chunks])
    query_vecs = embedder.embed([q["q"] for q in queries])
    misses = []
    for q, v in zip(queries, query_vecs):
        got = top_pages(v, chunk_vecs, chunks, k)
        if not {tuple(e) for e in q["expect"]} & set(got):
            misses.append({"q": q["q"], "got": got})
    hits = len(queries) - len(misses)
    return {"model": embedder.model, "hits": hits, "total": len(queries), "rate": hits / max(1, len(queries)), "misses": misses}


class KeywordBaseline(FakeEmbedder):
    """임베딩 없는 기준선 (글자 2개 묶음 겹침). FakeEmbedder와 같은 계산이다."""

    model = "keyword(2글자 묶음)"


def _real(model: str) -> Embedder:
    key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if not key:
        raise EmbedError("환경변수 OPENROUTER_API_KEY가 비어 있습니다")
    return OpenAICompatibleEmbedder(model=model, api_key=key, base_url=DEFAULT_BASE_URL)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.embed_eval", description="임베딩 모델별 상위 5개 적중률")
    ap.add_argument("--models", default="fake", help="쉼표 구분 모델 ID. fake는 호출 없는 기준선만")
    args = ap.parse_args(argv)
    spec = load_queries()
    chunks = chunk_event(parse_event(load_event(spec["event"])))
    queries = spec["queries"]
    print(f"[{spec['event']}] 청크 {len(chunks)}개 · 질의 {len(queries)}개 · 상위 {TOP_K}개 적중률")
    code = 0
    for name in ["keyword", *[m for m in args.models.split(",") if m and m != "fake"]]:
        try:
            r = evaluate(KeywordBaseline() if name == "keyword" else _real(name), chunks, queries)
        except EmbedError as e:
            print(f"  {name}: 실패 ({e})", file=sys.stderr)
            code = 4
            continue
        print(f"  {r['model']}: {r['hits']}/{r['total']} ({r['rate']:.0%})")
        for m in r["misses"]:
            print(f"    놓침: {m['q']} → {m['got']}")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
