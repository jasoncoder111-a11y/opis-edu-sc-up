"""임베딩 포트와 어댑터 (04_TRD 7절, 14.2 ISP: 임베딩만 되는 모델이 generate를 구현할 필요 없다).

- 저장 형식: 앞 1024차원으로 자르고 L2 정규화 (pgvector HNSW 한도 2,000차원 이내). fit()이 한다.
- 대체 모델은 벡터 공간이 달라 자동으로 넘어가지 않는다. 실패하면 EmbedError → 호출한 쪽이 임베딩 없이 진행한다
  (키워드·트라이그램 검색만으로 동작).
- 키는 환경변수에서만 읽고, 오류 메시지에 남기지 않는다.
"""
from __future__ import annotations

import hashlib
import math
import re
from typing import Protocol

import httpx

from .openai_compat import DEFAULT_BASE_URL

EMBED_DIM = 1024


class EmbedError(Exception):
    """임베딩을 만들지 못했다 (한도·장애·응답 형식)."""


class Embedder(Protocol):
    model: str

    def embed(self, texts: list[str]) -> list[list[float]]: ...


def fit(vec: list[float], dim: int = EMBED_DIM) -> list[float]:
    """앞 dim차원으로 자르고 L2 정규화한다. 차원이 모자라면 EmbedError (0으로 채우면 검색이 조용히 틀어진다)."""
    if len(vec) < dim:
        raise EmbedError(f"임베딩 차원이 {len(vec)}로 {dim}보다 작습니다")
    cut = [float(x) for x in vec[:dim]]
    norm = math.sqrt(sum(x * x for x in cut))
    if norm == 0:
        raise EmbedError("길이가 0인 임베딩")
    return [x / norm for x in cut]


class OpenAICompatibleEmbedder:
    """OpenAI 호환 /embeddings. 입력을 배열로 묶어 호출 수를 줄인다 (04_TRD 3절 한도 대응)."""

    def __init__(self, *, model: str, api_key: str, base_url: str = DEFAULT_BASE_URL, timeout: float = 120.0,
                 batch_size: int = 32, transport: httpx.BaseTransport | None = None) -> None:
        self.model = model
        self.batch_size = batch_size
        self._client = httpx.Client(
            base_url=base_url.rstrip("/"), timeout=timeout, transport=transport,
            headers={"Authorization": f"Bearer {api_key}", "X-Title": "OPIS-EDU pipeline"},
        )

    def embed(self, texts: list[str]) -> list[list[float]]:
        out: list[list[float]] = []
        for i in range(0, len(texts), self.batch_size):
            out += self._batch(texts[i:i + self.batch_size])
        return out

    def _batch(self, texts: list[str]) -> list[list[float]]:
        try:
            r = self._client.post("/embeddings", json={"model": self.model, "input": texts})
        except httpx.HTTPError as e:
            raise EmbedError(f"연결 실패: {type(e).__name__}") from None
        if r.status_code != 200:
            raise EmbedError(f"임베딩 요청 실패({r.status_code})")
        try:
            data = r.json()
            rows = sorted(data["data"], key=lambda d: d["index"])
            vecs = [fit(d["embedding"]) for d in rows]
        except (ValueError, KeyError, TypeError):
            raise EmbedError("임베딩 응답 형식이 다릅니다") from None
        if len(vecs) != len(texts):
            raise EmbedError(f"임베딩 {len(vecs)}개가 입력 {len(texts)}개와 다릅니다")
        return vecs


class FakeEmbedder:
    """결정적 가짜: 글자 2개 묶음을 해시해 차원에 더한다. 겹치는 낱말이 많을수록 코사인 유사도가 높다 (테스트용)."""

    model = "fake/embed-v1"

    def embed(self, texts: list[str]) -> list[list[float]]:
        out = []
        for t in texts:
            v = [0.0] * EMBED_DIM
            s = re.sub(r"\s+", "", t)
            for i in range(len(s) - 1):
                h = int.from_bytes(hashlib.sha256(s[i:i + 2].encode("utf-8")).digest()[:4], "big")
                v[h % EMBED_DIM] += 1.0
            if not any(v):
                v[0] = 1.0
            out.append(fit(v))
        return out
