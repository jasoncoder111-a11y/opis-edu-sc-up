"""T2.10 그림 캡션: 가짜 vision 어댑터·가짜 DB·가짜 저장소 (네트워크·AI·DB 없음)."""
from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

import httpx
import pytest

from pipeline import caption as cap
from pipeline.ai.fake import FakeGenerator, ScriptedGenerator
from pipeline.ai.openai_compat import OpenAICompatibleGenerator
from pipeline.ai.port import GenerateRequest
from pipeline.ai.profiles import fake_router, openrouter_router
from pipeline.ai.router import Profile, ResponseCache, Router, UsageLedger
from pipeline.schemas import ParsedEvent

PNG = b"\x89PNG\r\n\x1a\nfake-image-bytes"


def _row(i: int, *, page: int | None = 3, ocr: str | None = "RCP 펌프\n유량 120 gpm") -> tuple[Any, ...]:
    return (f"00000000-0000-0000-0000-00000000000{i}", "2025-09-19_월성2호기", page, f"p{page}-img{i}",
            f"ev/p{page:03d}_img{i:02d}_abc.png" if page else f"ev/img{i}.png", 0, ocr, "investigation", None)


class FakeCursor:
    def __init__(self, conn: "FakeConn") -> None:
        self.conn = conn
        self.rowcount = 0
        self._rows: list[tuple[Any, ...]] = []

    def __enter__(self) -> "FakeCursor":
        return self

    def __exit__(self, *a: object) -> None:
        return None

    def execute(self, sql: str, params: Any = None) -> None:
        self.conn.executed.append((sql, params))
        if "from public.figures f" in sql:
            ev, limit = params["event"], params["limit"]
            self._rows = [r for r in self.conn.rows if ev is None or r[1] == ev][:limit]
        elif sql.strip().startswith("update public.figures"):
            fid = params[2]
            if fid in self.conn.published or fid in self.conn.written:
                self.rowcount = 0
            else:
                self.conn.written[fid] = {"caption": params[0], "alt": params[1]}
                self.rowcount = 1
        elif "insert into public.ai_provenance" in sql:
            self.conn.provenance.append(params)

    def fetchall(self) -> list[tuple[Any, ...]]:
        return self._rows


class FakeConn:
    def __init__(self, rows: list[tuple[Any, ...]]) -> None:
        self.rows = rows
        self.executed: list[tuple[str, Any]] = []
        self.written: dict[str, dict[str, str]] = {}
        self.published: set[str] = set()
        self.provenance: list[Any] = []

    def cursor(self) -> FakeCursor:
        return FakeCursor(self)

    def transaction(self) -> "FakeConn":
        return self

    def __enter__(self) -> "FakeConn":
        return self

    def __exit__(self, *a: object) -> None:
        return None


class FakeStorage:
    def __init__(self, fail: set[str] | None = None, size: int | None = None) -> None:
        self.fail = fail or set()
        self.size = size
        self.fetched: list[str] = []

    def fetch(self, path: str) -> tuple[bytes, str]:
        self.fetched.append(path)
        if path in self.fail:
            raise cap.StorageError("그림 받기 실패(404)")
        return (b"x" * self.size if self.size else PNG), "image/png"


def _vision_router(gen: Any) -> Router:
    return Router(profiles=[Profile("v", ("vision",), gen.model, 1, gen)], sleep=lambda _s: None)


def _quiet(_msg: str) -> None:
    return None


# ---------------------------------------------------------------- 미리보기
def test_미리보기는_목록만_보여_주고_AI_그림_쓰기가_없다() -> None:
    conn = FakeConn([_row(1), _row(2)])
    storage = FakeStorage()
    gen = FakeGenerator("fake/vision-v1")
    lines: list[str] = []
    s = cap.run(conn, event=None, limit=20, dry_run=True, router=_vision_router(gen), storage=storage, log=lines.append)
    assert s.targets == 2 and s.written == 0
    assert gen.requests == [] and storage.fetched == [] and conn.written == {}
    assert all(not sql.strip().startswith(("update", "insert")) for sql, _ in conn.executed)
    assert any("미리보기" in ln for ln in lines)


def test_대상_조건은_캡션_없고_게시_전인_그림만() -> None:
    sql = cap.SELECT_TARGETS
    assert "ai_captioned_at is null" in sql and "status <> 'published'" in sql and "storage_path is not null" in sql
    assert "status <> 'published'" in cap.UPDATE_FIGURE and "ai_captioned_at is null" in cap.UPDATE_FIGURE
    # 상태·검수 상태는 바꾸지 않는다 (게시는 관리자만)
    assert "status =" not in cap.UPDATE_FIGURE.split("where")[0] and "qa_status" not in cap.UPDATE_FIGURE


def test_사건과_개수_제한() -> None:
    rows = [_row(1), _row(2), (*_row(3)[:1], "2024-01-01_고리2호기", *_row(3)[2:])]
    conn = FakeConn(rows)
    s = cap.run(conn, event="2024-01-01_고리2호기", limit=20, dry_run=True, log=_quiet)
    assert s.targets == 1
    s = cap.run(conn, event=None, limit=2, dry_run=True, log=_quiet)
    assert s.targets == 2


# ---------------------------------------------------------------- 적용 (가짜 vision)
def test_적용하면_캡션과_대체_텍스트를_초안으로_쓰고_출처를_남긴다() -> None:
    conn = FakeConn([_row(1)])
    gen = FakeGenerator("fake/vision-v1")
    lines: list[str] = []
    s = cap.run(conn, event=None, limit=20, dry_run=False, router=_vision_router(gen), storage=FakeStorage(),
                parse=lambda _e: None, log=lines.append)
    assert s.written == 1 and not s.failed
    fid = _row(1)[0]
    assert conn.written[fid]["caption"].startswith("보고서 3쪽 그림")
    # 로그(공개 Actions 요약)에는 캡션·대체 텍스트 본문을 찍지 않는다
    assert not any(conn.written[fid]["caption"] in ln or conn.written[fid]["alt"] in ln for ln in lines)
    assert conn.written[fid]["alt"]
    # 그림은 data URL로 보낸다 (서명 URL을 외부에 넘기지 않는다)
    req = gen.requests[0]
    assert req.task == "figure_caption" and len(req.images) == 1
    assert req.images[0] == "data:image/png;base64," + base64.b64encode(PNG).decode()
    assert "sign" not in req.prompt and "token=" not in req.prompt
    # OCR·쪽 번호가 근거로 들어간다
    assert req.payload["ocr_text"].startswith("RCP 펌프") and req.payload["page"] == 3
    # 출처 1행: 모델·프로필·근거 쪽·프롬프트 버전
    (target, model, profile, used, refs, version), = conn.provenance
    assert target == fid and model == "fake/vision-v1" and profile == "v" and used == ["fake/vision-v1"]
    assert json.loads(refs)[0]["page"] == 3 and "figure_caption" in json.loads(version)


def test_쪽_본문을_근거로_넣는다(parsed: ParsedEvent) -> None:
    doc = parsed.doc("investigation")
    assert doc is not None
    page = next(p for p in doc.pages if len(p.text.strip()) > 50)
    row = _row(1, page=page.page)
    conn = FakeConn([row])
    gen = FakeGenerator("fake/vision-v1")
    cap.run(conn, event=None, limit=1, dry_run=False, router=_vision_router(gen), storage=FakeStorage(),
            parse=lambda _e: parsed, log=_quiet)
    body = gen.requests[0].payload["page_text"]
    assert body and body == page.text.strip()[: cap.PAGE_MAX]


def test_규칙을_어기면_다시_요청하고_통과한_것만_쓴다() -> None:
    bad = {"caption": "작업자 실수로 생긴 밸브 그림", "alt": "밸브가 보인다"}
    good = {"caption": "RCP 펌프 계통도", "alt": "RCP 펌프와 유량 120 gpm 표시가 있는 계통도"}
    gen = ScriptedGenerator("fake/vision-v1", [bad, good])
    conn = FakeConn([_row(1)])
    s = cap.run(conn, event=None, limit=1, dry_run=False, router=_vision_router(gen), storage=FakeStorage(),
                parse=lambda _e: None, log=_quiet)
    assert s.written == 1
    assert "비난 표현" in gen.requests[1].prompt and gen.requests[1].images == gen.requests[0].images
    assert conn.written[_row(1)[0]] == good


def test_끝까지_규칙을_어기면_쓰지_않고_실패로_센다() -> None:
    bad = {"caption": "유량 999 gpm 그래프", "alt": "유량 999 gpm"}
    gen = ScriptedGenerator("fake/vision-v1", [bad, bad, bad])
    conn = FakeConn([_row(1)])
    s = cap.run(conn, event=None, limit=1, dry_run=False, router=_vision_router(gen), storage=FakeStorage(),
                parse=lambda _e: None, log=_quiet)
    assert s.written == 0 and len(s.failed) == 1 and conn.written == {} and conn.provenance == []


def test_그림_받기_실패와_큰_그림은_건너뛰고_나머지는_계속() -> None:
    conn = FakeConn([_row(1), _row(2)])
    gen = FakeGenerator("fake/vision-v1")
    storage = FakeStorage(fail={_row(1)[4]})
    s = cap.run(conn, event=None, limit=5, dry_run=False, router=_vision_router(gen), storage=storage,
                parse=lambda _e: None, log=_quiet)
    assert len(s.failed) == 1 and s.written == 1
    s2 = cap.run(FakeConn([_row(3)]), event=None, limit=5, dry_run=False, router=_vision_router(gen),
                 storage=FakeStorage(size=cap.IMAGE_MAX_BYTES + 1), parse=lambda _e: None, log=_quiet)
    assert s2.written == 0 and len(s2.skipped) == 1


def test_그_사이_게시된_그림은_쓰지_않는다() -> None:
    conn = FakeConn([_row(1)])
    conn.published.add(_row(1)[0])
    s = cap.run(conn, event=None, limit=1, dry_run=False, router=_vision_router(FakeGenerator("fake/vision-v1")),
                storage=FakeStorage(), parse=lambda _e: None, log=_quiet)
    assert s.written == 0 and len(s.skipped) == 1 and conn.provenance == []


def test_일일_한도에서_멈추고_캐시로_이어간다(tmp_path: Path) -> None:
    gen = FakeGenerator("fake/vision-v1")

    def router() -> Router:
        return Router(profiles=[Profile("v", ("vision",), gen.model, 1, gen)], sleep=lambda _s: None,
                      ledger=UsageLedger(1, state_dir=tmp_path), cache=ResponseCache(tmp_path / "calls.jsonl"))

    conn = FakeConn([_row(1), _row(2)])
    s = cap.run(conn, event=None, limit=5, dry_run=False, router=router(), storage=FakeStorage(),
                parse=lambda _e: None, log=_quiet)
    assert s.written == 1 and s.stopped
    # 쓴 그림은 다음 실행 대상에서 빠진다 (DB가 체크포인트), 남은 그림은 다음 날 처리
    conn.rows = [r for r in conn.rows if r[0] not in conn.written]
    assert [r[0] for r in conn.rows] == [_row(2)[0]]
    # 같은 요청은 캐시로 답해 한도를 쓰지 않는다
    again = FakeConn([_row(1)])
    s3 = cap.run(again, event=None, limit=5, dry_run=False, router=router(), storage=FakeStorage(),
                 parse=lambda _e: None, log=_quiet)
    assert s3.written == 1 and len(gen.requests) == 1


def test_caption_problems() -> None:
    src = "RCP 펌프 유량 120 gpm"
    assert cap.caption_problems("RCP 펌프 계통도", "펌프 계통도", src) == []
    assert any("비어" in p for p in cap.caption_problems("", "x", src))
    assert any("60자" in p for p in cap.caption_problems("가" * 61, "x", src))
    assert any("200자" in p for p in cap.caption_problems("x", "가" * 201, src))
    assert any("수치" in p for p in cap.caption_problems("유량 999 gpm", "x", src))
    assert any("비난" in p for p in cap.caption_problems("부주의 그림", "x", src))


# ---------------------------------------------------------------- CLI·설정
def test_CLI_기본은_미리보기이고_DB_주소가_없으면_아무것도_안_한다(monkeypatch: pytest.MonkeyPatch,
                                                         capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.delenv("SUPABASE_DB_URL", raising=False)
    assert cap.main([]) == 0
    assert "SUPABASE_DB_URL" in capsys.readouterr().out


def test_CLI_가짜_모델로는_쓰지_않는다(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPABASE_DB_URL", "postgresql://unused")
    assert cap.main(["--apply", "--model", "fake"]) == 2


def test_CLI_적용에_저장소_키가_없으면_호출하지_않는다(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SUPABASE_DB_URL", "postgresql://unused")
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    assert cap.main(["--apply"]) == 2


def test_기본_프로필에_vision_용도가_있고_가짜_라우터도_있다(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "dummy-not-used")
    r = openrouter_router(tmp_path, tmp_path / "c.jsonl")  # 어댑터만 만들고 호출은 하지 않는다
    assert r.candidates("vision")
    assert fake_router().candidates("vision")


# ---------------------------------------------------------------- 저장소·어댑터 (httpx 가짜 전송)
def test_저장소는_서명_URL로_받고_키를_헤더로만_쓴다() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        if request.method == "POST":
            return httpx.Response(200, json={"signedURL": "/object/sign/figures/ev/p003.png?token=t"})
        return httpx.Response(200, content=PNG, headers={"content-type": "image/png"})

    st = cap.FigureStorage("https://x.supabase.co/", "sb_secret_test", transport=httpx.MockTransport(handler))
    data, ctype = st.fetch("ev/p003.png")
    assert data == PNG and ctype == "image/png"
    assert str(seen[0].url) == "https://x.supabase.co/storage/v1/object/sign/figures/ev/p003.png"
    assert json.loads(seen[0].content) == {"expiresIn": cap.SIGN_SECONDS}
    assert seen[0].headers["apikey"] == "sb_secret_test" and "authorization" not in seen[0].headers
    assert str(seen[1].url).startswith("https://x.supabase.co/storage/v1/object/sign/figures/ev/p003.png?token=")


def test_저장소_실패는_StorageError() -> None:
    st = cap.FigureStorage("https://x.supabase.co", "eyJ.jwt", transport=httpx.MockTransport(lambda r: httpx.Response(400)))
    with pytest.raises(cap.StorageError):
        st.fetch("ev/p.png")


def test_어댑터는_그림을_image_url_조각으로_보낸다() -> None:
    seen: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["body"] = json.loads(request.content)
        return httpx.Response(200, json={"choices": [{"message": {"content": "{}"}}]})

    gen = OpenAICompatibleGenerator(model="m", api_key="k", base_url="https://example.invalid/v1",
                                    transport=httpx.MockTransport(handler))
    gen.generate(GenerateRequest(task="figure_caption", system="s", prompt="p", images=("data:image/png;base64,AAA",)))
    user = seen["body"]["messages"][1]["content"]
    assert user == [{"type": "text", "text": "p"}, {"type": "image_url", "image_url": {"url": "data:image/png;base64,AAA"}}]
    gen.generate(GenerateRequest(task="t", system="s", prompt="p"))
    assert seen["body"]["messages"][1]["content"] == "p"  # 그림이 없으면 예전 형식 그대로


def test_캐시_키는_그림이_다르면_다르고_그림이_없으면_예전과_같다() -> None:
    a = GenerateRequest(task="t", system="s", prompt="p", images=("data:a",))
    b = GenerateRequest(task="t", system="s", prompt="p", images=("data:b",))
    plain = GenerateRequest(task="t", system="s", prompt="p")
    assert ResponseCache.key("m", a) != ResponseCache.key("m", b)
    assert ResponseCache.key("m", plain) != ResponseCache.key("m", a)
    import hashlib

    h = hashlib.sha256()
    for part in ("m", "t", "s", "p", "0.2", "True"):
        h.update(part.encode())
        h.update(b"\x00")
    assert ResponseCache.key("m", plain) == h.hexdigest()
