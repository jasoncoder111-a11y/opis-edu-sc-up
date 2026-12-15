"""T2.6 chunk + embed: 보고서 쪽을 500~800자 청크로 나누고 임베딩을 만들어 chunks 표를 채운다 (04_TRD 6절 ③, 7절).

사용: python -m pipeline.chunk (--event 2025-09-19_월성2호기 | --all) [--model fake|openrouter] [--dry-run]
연결: SUPABASE_DB_URL (pipeline.load와 같다). 없으면 안내만 출력하고 종료 코드 0.

- 청크는 쪽을 넘지 않는다 (chunks.page가 인용 쪽 번호다). section은 그 쪽에서 가장 뒤에 시작한 절.
- 문서 단위로 지우고 다시 넣는다 (재실행해도 같은 결과). 사건·문서 행이 DB에 없으면 그 문서는 건너뛴다.
- 임베딩이 실패하면 embedding을 비운 채 넣는다: 키워드·트라이그램 검색은 동작하고, 다음 실행에서 다시 채운다.
- tsvector는 DB의 생성 열(tsv)이 만든다.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass
from typing import Any

from .ai.embed import EmbedError, Embedder, FakeEmbedder, OpenAICompatibleEmbedder
from .ai.openai_compat import DEFAULT_BASE_URL
from .config import PROFILES_FILE, list_event_ids, load_event
from .parse import parse_event
from .schemas import ParsedDocument, ParsedEvent

MAX_CHARS = 800
MIN_CHARS = 200  # 이보다 짧은 끝 조각은 앞 청크에 붙인다 (합쳐서 MAX_CHARS + MIN_CHARS 미만)


@dataclass(frozen=True)
class Chunk:
    document: str  # investigation | grade
    page: int
    section: str | None
    content: str


def _pieces(line: str) -> list[str]:
    """MAX_CHARS보다 긴 줄은 문장 끝에서, 그래도 길면 글자 수로 자른다."""
    if len(line) <= MAX_CHARS:
        return [line]
    out: list[str] = []
    cur = ""
    for sent in re.split(r"(?<=[.!?。])\s+|(?<=다\.)\s*", line):
        while len(sent) > MAX_CHARS:
            if cur:
                out.append(cur)
                cur = ""
            out.append(sent[:MAX_CHARS])
            sent = sent[MAX_CHARS:]
        if cur and len(cur) + 1 + len(sent) > MAX_CHARS:
            out.append(cur)
            cur = sent
        else:
            cur = f"{cur} {sent}".strip()
    return out + ([cur] if cur else [])


def split_page(text: str) -> list[str]:
    """한 쪽의 글을 줄 단위로 모아 MAX_CHARS 이내 청크로 나눈다."""
    chunks: list[str] = []
    cur = ""
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        for piece in _pieces(line):
            if cur and len(cur) + 1 + len(piece) > MAX_CHARS:
                chunks.append(cur)
                cur = piece
            else:
                cur = f"{cur}\n{piece}" if cur else piece
    if cur:
        chunks.append(cur)
    if len(chunks) > 1 and len(chunks[-1]) < MIN_CHARS and len(chunks[-2]) + len(chunks[-1]) < MAX_CHARS + MIN_CHARS:
        tail = chunks.pop()
        chunks[-1] = f"{chunks[-1]}\n{tail}"
    return chunks


def chunk_document(doc: ParsedDocument) -> list[Chunk]:
    out: list[Chunk] = []
    for page in doc.pages:
        on = doc.sections_on(page.page)
        sec = max(on, key=lambda s: s.start_page) if on else None
        label = f"{sec.number} {sec.title}".strip() if sec and sec.number != "0" else None
        out += [Chunk(doc.kind, page.page, label, c) for c in split_page(page.text)]
    return out


def chunk_event(parsed: ParsedEvent) -> list[Chunk]:
    return [c for d in parsed.documents for c in chunk_document(d)]


def embed_text(c: Chunk) -> str:
    """임베딩 입력: 절 제목을 앞에 붙여 짧은 청크도 문맥을 갖게 한다 (저장하는 content는 원문 그대로)."""
    return f"{c.section}\n{c.content}" if c.section else c.content


def vector_literal(vec: list[float]) -> str:
    return "[" + ",".join(f"{x:.6f}" for x in vec) + "]"


def load_chunks(conn: Any, event_id: str, chunks: list[Chunk], vectors: list[list[float]] | None, model: str | None) -> list[str]:
    """문서별로 지우고 다시 넣는다 (한 트랜잭션). 진행 기록 줄을 돌려준다."""
    log: list[str] = []
    with conn.transaction(), conn.cursor() as cur:
        cur.execute("""select d.kind, d.id from public.documents d join public.events e on e.id = d.event_id
                       where e.source_folder = %s""", (event_id,))
        doc_ids = {k: i for k, i in cur.fetchall()}
        for kind in sorted({c.document for c in chunks}):
            if kind not in doc_ids:
                log.append(f"{kind}: DB에 문서 행이 없어 건너뜀")
                continue
            cur.execute("delete from public.chunks where document_id = %s", (doc_ids[kind],))
            n = 0
            for i, c in enumerate(chunks):
                if c.document != kind:
                    continue
                vec = vector_literal(vectors[i]) if vectors else None
                cur.execute(
                    """insert into public.chunks (document_id, page, section, content, embedding, embedding_model)
                       values (%s, %s, %s, %s, %s::extensions.vector, %s)""",
                    (doc_ids[kind], c.page, c.section, c.content, vec, model if vec else None))
                n += 1
            log.append(f"{kind}: 청크 {n}개 ({'임베딩 ' + str(model) if vectors else '임베딩 없음'})")
    return log


def openrouter_embedder(profiles_file: Any = PROFILES_FILE) -> Embedder:
    cfg = json.loads(profiles_file.read_text(encoding="utf-8"))
    emb = cfg.get("embedding") or {}
    defaults = cfg.get("defaults", {})
    key_env = emb.get("api_key_env", defaults.get("api_key_env", "OPENROUTER_API_KEY"))
    api_key = os.environ.get(key_env, "").strip()
    if not api_key or not emb.get("model"):
        raise EmbedError(f"임베딩 설정이 없습니다 (profiles.json embedding.model, 환경변수 {key_env})")
    return OpenAICompatibleEmbedder(model=emb["model"], api_key=api_key,
                                    base_url=emb.get("base_url", defaults.get("base_url", DEFAULT_BASE_URL)),
                                    batch_size=int(emb.get("batch_size", 32)))


def run_event(event_id: str, model_name: str, dry_run: bool) -> tuple[int, int, int, str | None]:
    """사건 1건. (종료 코드, 청크 수, 임베딩 수, 문제) — 문제는 요약에 적을 짧은 글(없으면 None)."""
    try:
        ref = load_event(event_id)
    except KeyError as e:
        print(f"오류: {e}", file=sys.stderr)
        return 2, 0, 0, "index.csv에 없음"
    chunks = chunk_event(parse_event(ref))
    sizes = [len(c.content) for c in chunks]
    print(f"[{ref.id}] 청크 {len(chunks)}개 · 평균 {sum(sizes) // max(1, len(sizes))}자 · 최대 {max(sizes, default=0)}자")
    if dry_run:
        return 0, len(chunks), 0, None
    url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not url:
        print("::notice::SUPABASE_DB_URL이 없어 청크 적재를 건너뜁니다.")
        return 0, len(chunks), 0, None
    vectors: list[list[float]] | None = None
    model: str | None = None
    problem: str | None = None
    try:
        embedder: Embedder = FakeEmbedder() if model_name == "fake" else openrouter_embedder()
        vectors, model = embedder.embed([embed_text(c) for c in chunks]), embedder.model
    except EmbedError as e:
        print(f"::warning::임베딩 실패({e}) → 임베딩 없이 적재합니다 (키워드 검색만 동작).")
        problem = "임베딩 실패 (임베딩 없이 적재)"
    import psycopg

    try:
        with psycopg.connect(url, autocommit=True, connect_timeout=20, application_name="opis-edu-pipeline-chunk") as conn:
            log = load_chunks(conn, ref.id, chunks, vectors, model)
    except psycopg.Error as e:
        print(f"청크 적재 실패: {type(e).__name__} (sqlstate {getattr(e, 'sqlstate', None)})", file=sys.stderr)
        return 1, len(chunks), 0, "적재 실패"
    for line in log:
        print(f"  {line}")
    return 0, len(chunks), len(vectors or []), problem


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.chunk", description="보고서 청크·임베딩을 chunks 표에 적재")
    target = ap.add_mutually_exclusive_group(required=True)
    target.add_argument("--event")
    target.add_argument("--all", action="store_true", help="index.csv의 모든 사건 (한 건이 실패해도 나머지는 계속)")
    ap.add_argument("--model", choices=["fake", "openrouter"], default="fake")
    ap.add_argument("--dry-run", action="store_true", help="DB에 쓰지 않고 청크 수만 출력 (임베딩 호출도 하지 않는다)")
    args = ap.parse_args(argv)
    ids = list_event_ids() if args.all else [args.event]
    results = [run_event(i, args.model, args.dry_run) for i in ids]
    problems = [f"{i}: {r[3]}" for i, r in zip(ids, results) if r[3]]
    print(f"합계: 사건 {len(ids)}건 · 청크 {sum(r[1] for r in results)}개 · 임베딩 {sum(r[2] for r in results)}개 · 문제 {len(problems)}건")
    for p in problems:
        print(f"  문제 — {p}")
    return max((r[0] for r in results), default=0)


if __name__ == "__main__":
    raise SystemExit(main())
