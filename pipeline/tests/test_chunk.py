"""T2.6 청크·임베딩: 쪽을 넘지 않는 500~800자 청크, 1024차원 절단·정규화, 문서 단위 재적재."""
from __future__ import annotations

import json
import math
import os
from typing import Any

import httpx
import pytest

from pipeline.ai.embed import EMBED_DIM, EmbedError, FakeEmbedder, OpenAICompatibleEmbedder, fit
from pipeline import chunk as chunk_mod
from pipeline.chunk import MAX_CHARS, MIN_CHARS, Chunk, chunk_event, embed_text, load_chunks, split_page, vector_literal
from pipeline.schemas import ParsedEvent

from .conftest import EVENT_ID


def test_월성2_보고서를_빠짐없이_쪽_안에서_나눈다(parsed: ParsedEvent) -> None:
    chunks = chunk_event(parsed)
    assert chunks and all(0 < len(c.content) < MAX_CHARS + MIN_CHARS for c in chunks)
    for doc in parsed.documents:
        mine = [c for c in chunks if c.document == doc.kind]
        assert {c.page for c in mine} == {p.page for p in doc.pages if p.text.strip()}
        for page in doc.pages:  # 글자를 잃지 않는다 (공백만 다르다)
            joined = "".join("".join(c.content.split()) for c in mine if c.page == page.page)
            assert joined == "".join(page.text.split())
    assert any(c.section for c in chunks)


def test_긴_줄은_문장_끝에서_자르고_짧은_끝_조각은_앞에_붙인다() -> None:
    sent = "밸브를 점검하였다. "
    parts = split_page(sent * 100)  # 한 줄 1,100자
    assert len(parts) >= 2 and all(len(p) <= MAX_CHARS for p in parts) and all(p.endswith("다.") for p in parts)
    assert split_page("가" * 790 + "\n" + "나" * 30) == ["가" * 790 + "\n" + "나" * 30]
    assert split_page("\n  \n") == []


def test_임베딩은_1024차원으로_자르고_정규화한다() -> None:
    v = fit([3.0, 4.0] + [0.0] * 2046)
    assert len(v) == EMBED_DIM and v[:2] == [0.6, 0.8]
    with pytest.raises(EmbedError):
        fit([1.0] * 512)
    with pytest.raises(EmbedError):
        fit([0.0] * 2048)


def test_어댑터는_배열로_묶어_호출하고_순서를_맞춘다() -> None:
    calls: list[dict[str, Any]] = []

    def handler(req: httpx.Request) -> httpx.Response:
        body = json.loads(req.content)
        calls.append(body)
        data = [{"index": i, "embedding": [float(len(t))] + [1.0] * 2047} for i, t in enumerate(body["input"])]
        return httpx.Response(200, json={"data": list(reversed(data))})

    e = OpenAICompatibleEmbedder(model="m/embed", api_key="k", batch_size=2, transport=httpx.MockTransport(handler))
    vecs = e.embed(["a", "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", "c"])
    assert [len(c["input"]) for c in calls] == [2, 1] and calls[0]["model"] == "m/embed"
    assert len(vecs) == 3 and vecs[1][0] > vecs[0][0] and all(abs(math.sqrt(sum(x * x for x in v)) - 1) < 1e-9 for v in vecs)


def test_어댑터_실패는_EmbedError이고_키를_남기지_않는다() -> None:
    e = OpenAICompatibleEmbedder(model="m", api_key="sk-secret", transport=httpx.MockTransport(lambda r: httpx.Response(429)))
    with pytest.raises(EmbedError) as err:
        e.embed(["a"])
    assert "429" in str(err.value) and "sk-secret" not in str(err.value)


def test_가짜_임베딩은_비슷한_글이_더_가깝다() -> None:
    a, b, c = FakeEmbedder().embed(["필터 격실에서 누설수를 회수하였다", "필터 격실 누설수 회수 조치", "안전문화 등급 평가 결과"])
    dot = lambda x, y: sum(p * q for p, q in zip(x, y))  # noqa: E731
    assert dot(a, b) > dot(a, c)
    assert embed_text(Chunk("investigation", 3, "2.1 사건 경위", "본문")) == "2.1 사건 경위\n본문"
    assert vector_literal([0.5, -0.25]) == "[0.500000,-0.250000]"


def test_all은_사건마다_돌고_한_건이_실패해도_계속한다(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(chunk_mod, "list_event_ids", lambda: ["없는_사건", EVENT_ID])
    monkeypatch.setenv("SUPABASE_DB_URL", "postgresql://unused")  # dry-run은 DB·임베딩을 쓰지 않는다
    assert chunk_mod.main(["--all", "--dry-run", "--model", "openrouter"]) == 2
    out = capsys.readouterr().out
    assert f"[{EVENT_ID}] 청크" in out and "합계: 사건 2건" in out and "임베딩 0개 · 문제 1건" in out
    assert "문제 — 없는_사건: index.csv에 없음" in out
    assert chunk_mod.main(["--event", EVENT_ID, "--dry-run"]) == 0
    with pytest.raises(SystemExit):  # 대상은 하나만
        chunk_mod.main(["--all", "--event", EVENT_ID])


def test_index_csv의_사건을_모두_나열한다() -> None:
    from pipeline.config import list_event_ids, load_event

    ids = list_event_ids()
    assert EVENT_ID in ids
    assert len(ids) == len(set(ids)) and load_event(ids[-1]).id == ids[-1]


DB_URL = os.environ.get("PIPELINE_TEST_DB_URL")


@pytest.mark.skipif(not DB_URL, reason="PIPELINE_TEST_DB_URL 없음 (로컬 시험 DB에서만)")
def test_청크를_문서_단위로_다시_적재한다(parsed: ParsedEvent) -> None:
    import psycopg

    assert DB_URL
    chunks = chunk_event(parsed)
    vectors = FakeEmbedder().embed([embed_text(c) for c in chunks])
    conn = psycopg.connect(DB_URL)  # 끝에 전부 되돌린다
    try:
        for vecs, model in ((vectors, "fake/embed-v1"), (None, None), (vectors, "fake/embed-v1")):
            log = load_chunks(conn, EVENT_ID, chunks, vecs, model)
            with conn.cursor() as cur:
                cur.execute("""select count(*), count(c.embedding), count(distinct c.embedding_model)
                               from public.chunks c join public.documents d on d.id = c.document_id
                               join public.events e on e.id = d.event_id where e.source_folder = %s""", (EVENT_ID,))
                total, embedded, models = cur.fetchone()
            assert not any("건너뜀" in line for line in log) and total == len(chunks)  # 다시 넣어도 늘지 않는다
            assert embedded == (total if vecs else 0) and models == (1 if vecs else 0)
        with conn.cursor() as cur:  # 벡터 검색이 실제로 돈다. pgvector가 extensions 스키마에 있어 연산자에 스키마를 적는다
            q = vector_literal(FakeEmbedder().embed([embed_text(chunks[0])])[0])
            cur.execute("""select content from public.chunks
                           order by embedding operator(extensions.<=>) %s::extensions.vector limit 1""", (q,))
            assert cur.fetchone()[0] == chunks[0].content
    finally:
        conn.rollback()
        conn.close()
