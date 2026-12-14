"""T2.7 임베딩 품질 테스트 도구: 정답표가 원문과 맞는지, 적중률 계산이 맞는지 (실제 모델 호출 없음)."""
from __future__ import annotations

from pipeline.ai.embed import FakeEmbedder
from pipeline.chunk import Chunk, chunk_event
from pipeline.embed_eval import evaluate, load_queries, top_pages
from pipeline.schemas import ParsedEvent

from .conftest import EVENT_ID


def test_정답표의_모든_쪽에_근거_낱말이_실제로_있다(parsed: ParsedEvent) -> None:
    spec = load_queries()
    assert spec["event"] == EVENT_ID and len(spec["queries"]) == 20
    assert len({q["q"] for q in spec["queries"]}) == 20
    for q in spec["queries"]:
        assert q["expect"] and q["keywords"]
        for doc, page in q["expect"]:
            text = parsed.page_text(doc, page)
            assert text is not None, f"{q['q']}: {doc} {page}쪽 없음"
            flat = " ".join(text.split())
            assert any(k in text or k in flat for k in q["keywords"]), f"{q['q']}: {doc} {page}쪽에 {q['keywords']} 없음"


def test_적중률은_상위_5개에_정답_쪽이_있는지로_센다() -> None:
    chunks = [Chunk("investigation", i, None, t) for i, t in enumerate(
        ["감속재 펌프 정지", "필터 격실 누설수 회수", "작업계획서 승인", "배관 결빙 작업", "밸브 분해점검", "오링 교체", "삼중수소 배출량 평가"], start=1)]
    queries = [{"q": "삼중수소 배출량", "expect": [["investigation", 7]]},
               {"q": "삼중수소 배출량", "expect": [["grade", 7]]}]  # 문서가 다르면 적중이 아니다
    r = evaluate(FakeEmbedder(), chunks, queries)
    assert (r["hits"], r["total"], r["rate"]) == (1, 2, 0.5) and r["misses"][0]["got"][0] == ("investigation", 7)
    assert top_pages([1.0, 0.0], [[0.0, 1.0], [1.0, 0.0]], chunks[:2], k=1) == [("investigation", 2)]


def test_기준선은_월성2_질의_절반_이상을_찾는다(parsed: ParsedEvent) -> None:
    """글자 겹침만으로도 이 정도는 나온다. 실제 임베딩 모델은 이보다 높아야 채택한다."""
    r = evaluate(FakeEmbedder(), chunk_event(parsed), load_queries()["queries"])
    assert r["total"] == 20 and r["rate"] >= 0.5
