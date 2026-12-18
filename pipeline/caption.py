"""T2.10 그림 캡션·대체 텍스트 (04_TRD 6절 ⑤ "그림 캡션(vision 프로필)", 05_UXUI 7절 "AI 생성 캡션 → 검수").

사용: python -m pipeline.caption [--event 2025-09-19_월성2호기] [--limit 20] [--apply] [--model openrouter]

- 기본은 미리보기(--dry-run): DB에서 대상 그림 목록만 읽어 보여 준다. AI 호출·그림 내려받기·DB 쓰기 없음.
- --apply: 그림마다 비공개 버킷에서 서명 URL(service_role 키, 60초)로 바이트를 받아 data URL로 vision 프로필에 보내고,
  OCR 글자와 그 쪽 본문을 근거로 짧은 캡션(figures.ai_caption)과 대체 텍스트(figures.ai_description)를 쓴다.
  서명 URL 자체는 외부 AI 제공자에게 보내지 않는다.
- 대상: 아직 캡션이 없고(ai_captioned_at is null) **게시되지 않은**(status <> 'published') 그림. 게시는 관리자가
  /admin/figures에서 캡션·대체 텍스트를 보고 한다(검수 전 게시 금지). 게시된 그림은 건드리지 않는다.
- 쓰기 한 번 = figures 세 열 + ai_provenance 1행(target_type 'figure', purpose 'vision')을 한 트랜잭션으로.
  status·qa_status는 바꾸지 않는다.
- 체크포인트: 쓴 그림은 ai_captioned_at이 차서 다음 실행에서 빠진다. 응답 캐시(--out/_caption/calls.jsonl)와
  날짜별 호출 수(--out/_state)는 다른 단계와 같은 라우터 기능을 쓴다. 일일 예산을 다 쓰면 멈추고 종료 코드 3.
- 규칙 검사(쓰기 전): 길이, 비난 표현, 근거(OCR·쪽 본문)에 없는 수치. 어기면 오류를 알려 다시 요청하고(최대 2번),
  그래도 어기면 그 그림은 쓰지 않는다.

연결: SUPABASE_DB_URL(읽기·쓰기, DB 소유자 연결), --apply일 때 SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY(그림 받기)와
OPENROUTER_API_KEY. 출력에는 그림 id·사건·쪽·개수·모델 이름·오류 종류만 찍는다. 키·연결 문자열·서명 URL은 물론
캡션 본문도 찍지 않는다(공개 저장소 Actions 로그 = 공개, 검수 전 AI 생성물 비노출). 캡션은 /admin/figures에서 본다.
종료 코드: 0 완료 · 2 설정 오류(호출 안 함) · 3 일일 한도 도달(다음 실행에서 이어서) · 4 일부 그림 실패
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import sys
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from urllib.parse import quote

import httpx

from .ai.port import GenerateRequest
from .ai.router import AllProfilesFailed, DailyLimitReached, Router
from .config import DEFAULT_OUT_DIR, PROFILES_FILE, load_event
from .parse import parse_event
from .prompt_loader import load_prompt
from .qa.rules import BLAME_WORDS
from .schemas import ParsedEvent
from .textutil import quantities_in, squash

TASK = "figure_caption"
PURPOSE = "vision"
CAPTION_MAX = 60  # 마이그레이션 035 check와 같게
ALT_MAX = 200
OCR_MAX = 1500
PAGE_MAX = 1500
IMAGE_MAX_BYTES = 5 * 1024 * 1024  # 이보다 큰 그림은 보내지 않는다 (무료 제공자 요청 크기 한도)
SIGN_SECONDS = 60
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")  # 단위 없는 수치·기기번호 숫자도 근거에 있어야 한다
SYSTEM = (
    "너는 KINS OPIS 공개 원전 사건조사보고서의 그림을 설명하는 편집자다. "
    "그림에 보이는 것과 입력으로 준 글자만 쓰고 짐작하지 않는다. "
    "출력은 지시한 형식의 JSON 객체 하나만. 설명·마크다운·코드 펜스 없이."
)

SELECT_TARGETS = """
select f.id::text, e.source_folder, f.page, f.figure_no, f.storage_path, f.rotation, f.ocr_text,
       coalesce(d.kind, 'investigation'), f.document_id::text
  from public.figures f
  join public.events e on e.id = f.event_id
  left join public.documents d on d.id = f.document_id
 where f.ai_captioned_at is null
   and f.status <> 'published'
   and f.storage_path is not null
   and (%(event)s::text is null or e.source_folder = %(event)s::text)
 order by e.event_date desc, e.source_folder, f.page nulls last, f.storage_path
 limit %(limit)s
"""

UPDATE_FIGURE = """
update public.figures
   set ai_caption = %s, ai_description = %s, ai_captioned_at = now()
 where id = %s and status <> 'published' and ai_captioned_at is null
"""

INSERT_PROVENANCE = """
insert into public.ai_provenance
  (target_type, target_id, model, profile_name, purpose, models_used, source_refs, prompt_version, qa_iterations)
values ('figure', %s, %s, %s, 'vision', %s, %s::jsonb, %s::jsonb, 0)
"""


@dataclass(frozen=True)
class Target:
    id: str
    event: str  # events.source_folder (index.csv 폴더명)
    page: int | None
    figure_no: str | None
    storage_path: str
    rotation: int
    ocr_text: str | None
    document: str  # investigation | grade
    document_id: str | None


@dataclass
class Summary:
    targets: int = 0
    written: int = 0
    skipped: list[str] = field(default_factory=list)  # "id: 사유"
    failed: list[str] = field(default_factory=list)
    stopped: str | None = None  # 일일 한도 등으로 멈춘 사유


# ---------------------------------------------------------------- DB
def fetch_targets(conn: Any, event: str | None, limit: int) -> list[Target]:
    with conn.cursor() as cur:
        cur.execute(SELECT_TARGETS, {"event": event, "limit": limit})
        rows = cur.fetchall()
    return [Target(id=r[0], event=r[1], page=r[2], figure_no=r[3], storage_path=r[4], rotation=int(r[5] or 0),
                   ocr_text=r[6], document=r[7], document_id=r[8]) for r in rows]


def write_caption(conn: Any, t: Target, caption: str, alt: str, model: str, profile: str,
                  prompt_version: dict[str, str]) -> bool:
    """figures 세 열 + ai_provenance 1행을 한 트랜잭션으로. 그 사이 게시됐거나 이미 쓴 그림이면 False(아무것도 안 씀)."""
    refs = [{"document": t.document, "document_id": t.document_id, "page": t.page, "figure_id": t.id}]
    with conn.transaction(), conn.cursor() as cur:
        cur.execute(UPDATE_FIGURE, (caption, alt, t.id))
        if cur.rowcount != 1:
            return False
        cur.execute(INSERT_PROVENANCE, (t.id, model, profile, [model], json.dumps(refs, ensure_ascii=False),
                                        json.dumps(prompt_version, ensure_ascii=False, sort_keys=True)))
    return True


# ---------------------------------------------------------------- Storage
class StorageError(Exception):
    pass


class FigureStorage:
    """비공개 figures 버킷에서 서명 URL로 그림을 받는다. service_role 키는 이 클래스 밖으로 나가지 않는다."""

    def __init__(self, url: str, key: str, transport: httpx.BaseTransport | None = None) -> None:
        headers = {"apikey": key}
        if not key.startswith("sb_"):  # 예전 JWT 형식 service_role 키 (scripts/import_figures.py와 같다)
            headers["Authorization"] = f"Bearer {key}"
        self._base = url.rstrip("/") + "/storage/v1"
        self._client = httpx.Client(timeout=60, transport=transport, headers=headers)

    def fetch(self, path: str) -> tuple[bytes, str]:
        try:
            r = self._client.post(f"{self._base}/object/sign/figures/{quote(path)}", json={"expiresIn": SIGN_SECONDS})
            if r.status_code != 200:
                raise StorageError(f"서명 실패({r.status_code})")
            signed = (r.json() or {}).get("signedURL")
            if not signed:
                raise StorageError("서명 URL 없음")
            img = self._client.get(self._base + signed)
        except httpx.HTTPError as e:
            raise StorageError(f"연결 실패: {type(e).__name__}") from None
        if img.status_code != 200:
            raise StorageError(f"그림 받기 실패({img.status_code})")
        ctype = img.headers.get("content-type", "").split(";")[0].strip() or "image/png"
        return img.content, ctype


def data_url(data: bytes, content_type: str) -> str:
    return f"data:{content_type};base64,{base64.b64encode(data).decode('ascii')}"


# ---------------------------------------------------------------- 근거·검사
def page_text(parsed: ParsedEvent | None, document: str, page: int | None) -> str:
    if parsed is None or page is None:
        return ""
    doc = parsed.doc(document)  # type: ignore[arg-type]
    if doc is None:
        return ""
    for p in doc.pages:
        if p.page == page:
            return p.text.strip()[:PAGE_MAX]
    return ""


def caption_payload(t: Target, page_body: str) -> dict[str, Any]:
    return {
        "page": t.page,
        "figure_no": t.figure_no,
        "rotation": t.rotation,
        "ocr_text": (t.ocr_text or "").strip()[:OCR_MAX],
        "page_text": page_body,
    }


def caption_problems(caption: str, alt: str, source: str) -> list[str]:
    """빈 목록 = 통과. source = OCR 글자 + 쪽 본문 (squash 전)."""
    out: list[str] = []
    for name, text, limit in (("caption", caption, CAPTION_MAX), ("alt", alt, ALT_MAX)):
        if not text:
            out.append(f"{name}: 비어 있음")
            continue
        if len(text) > limit:
            out.append(f"{name}: {len(text)}자 ({limit}자 이내로)")
        if "\n" in text:
            out.append(f"{name}: 줄바꿈 없이 한 덩어리로")
        out += [f"{name}: 비난 표현 '{w}'" for w in BLAME_WORDS if w in text]
        src = squash(source).replace(",", "")
        nums = {n.replace(",", "") for n in _NUMBER.findall(text)} | quantities_in(text)
        out += [f"{name}: 그림·원문에 없는 수치 '{q}'" for q in sorted(nums) if squash(q) not in src]
    return out


def validator(source: str) -> Callable[[Any], dict[str, str]]:
    def validate(data: Any) -> dict[str, str]:
        caption = str(data.get("caption") or "").strip().rstrip(".")
        alt = str(data.get("alt") or "").strip()
        problems = caption_problems(caption, alt, source)
        if problems:
            raise ValueError("; ".join(problems))
        return {"caption": caption, "alt": alt}

    return validate


def prompt_version() -> dict[str, str]:
    p = load_prompt(TASK)
    return {p.name: p.version, "system": hashlib.sha256(SYSTEM.encode("utf-8")).hexdigest()[:12]}


def build_request(payload: dict[str, Any], image: str) -> GenerateRequest:
    prompt = load_prompt(TASK).text.replace("{{input_json}}", json.dumps(payload, ensure_ascii=False, indent=1))
    return GenerateRequest(task=TASK, system=SYSTEM, prompt=prompt, payload=payload, images=(image,))


# ---------------------------------------------------------------- 실행
def describe(t: Target) -> str:
    ocr = f"OCR {len((t.ocr_text or '').strip())}자" if (t.ocr_text or "").strip() else "OCR 없음"
    return f"{t.event} · {t.page or '?'}쪽 · {t.figure_no or '-'} · {ocr} · {t.id}"


def run(
    conn: Any,
    *,
    event: str | None,
    limit: int,
    dry_run: bool,
    router: Router | None = None,
    storage: FigureStorage | Any = None,
    parse: Callable[[str], ParsedEvent | None] | None = None,
    log: Callable[[str], None] = print,
) -> Summary:
    s = Summary()
    targets = fetch_targets(conn, event, limit)
    s.targets = len(targets)
    log(f"대상 그림 {len(targets)}개 (캡션 없음·게시 전{', 사건 ' + event if event else ''}, 최대 {limit}개)")
    if dry_run:
        for t in targets:
            log(f"  - {describe(t)}")
        log("미리보기만 했습니다: AI 호출·그림 받기·DB 쓰기 없음. 실제로 쓰려면 --apply")
        return s
    assert router is not None and storage is not None, "--apply에는 라우터와 저장소가 필요합니다"
    parse = parse or _parse_cached()
    version = prompt_version()
    for t in targets:
        try:
            data, ctype = storage.fetch(t.storage_path)
        except StorageError as e:
            s.failed.append(f"{t.id}: {e}")
            log(f"  실패 {describe(t)} — {e}")
            continue
        if len(data) > IMAGE_MAX_BYTES:
            s.skipped.append(f"{t.id}: 그림이 너무 큼({len(data) // 1024}KB)")
            log(f"  건너뜀 {describe(t)} — 그림이 너무 큼")
            continue
        body = page_text(parse(t.event), t.document, t.page)
        payload = caption_payload(t, body)
        source = f"{t.page or ''}쪽 {t.figure_no or ''}\n{payload['ocr_text']}\n{body}"
        try:
            out, routed = router.generate_json(PURPOSE, build_request(payload, data_url(data, ctype)),
                                               validate=validator(source))
        except DailyLimitReached as e:
            s.stopped = str(e)
            log(f"일일 한도로 멈춤: {e} — 다음 실행에서 이어서 처리합니다")
            break
        except AllProfilesFailed as e:
            s.failed.append(f"{t.id}: {str(e)[:200]}")
            log(f"  실패 {describe(t)} — {str(e)[:200]}")
            continue
        if write_caption(conn, t, out["caption"], out["alt"], routed.model, routed.profile, version):
            s.written += 1
            # 캡션 본문은 찍지 않는다: 공개 저장소의 Actions 로그는 누구나 본다 (검수 전 AI 생성물 비노출)
            log(f"  씀 {describe(t)} — {routed.model}{' (캐시)' if routed.cached else ''}")
        else:
            s.skipped.append(f"{t.id}: 그 사이 게시됐거나 이미 캡션이 있음")
            log(f"  건너뜀 {describe(t)} — 그 사이 게시됐거나 이미 캡션이 있음")
    return s


def _parse_cached() -> Callable[[str], ParsedEvent | None]:
    cache: dict[str, ParsedEvent | None] = {}

    def get(event: str) -> ParsedEvent | None:
        if event not in cache:
            try:
                cache[event] = parse_event(load_event(event))
            except (KeyError, FileNotFoundError, RuntimeError, ValueError):
                cache[event] = None  # 원문이 없으면 OCR 글자만 근거로 쓴다
        return cache[event]

    return get


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.caption", description="그림 캡션·대체 텍스트 초안 (vision 프로필)")
    ap.add_argument("--event", help="사건 ID(index.csv 폴더명). 없으면 전체 사건")
    ap.add_argument("--limit", type=int, default=20, help="이번 실행에서 처리할 그림 수 상한 (기본 20)")
    mode = ap.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", dest="dry_run", action="store_true", default=True,
                      help="기본값. 대상 목록만 보여 준다 (AI 호출·그림 받기·DB 쓰기 없음)")
    mode.add_argument("--apply", dest="dry_run", action="store_false", help="AI로 캡션을 만들어 figures에 초안으로 쓴다")
    ap.add_argument("--model", choices=["fake", "openrouter"], default="openrouter",
                    help="openrouter: profiles.json vision 프로필 + OPENROUTER_API_KEY. fake는 테스트용(DB에 쓰지 않음)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR, help="체크포인트 폴더 (기본 pipeline/out, gitignore)")
    ap.add_argument("--profiles", type=Path, default=PROFILES_FILE)
    args = ap.parse_args(argv)
    if args.limit < 1:
        print("오류: --limit은 1 이상", file=sys.stderr)
        return 2
    if not args.dry_run and args.model == "fake":
        print("설정 오류: 가짜 모델 결과는 DB에 쓰지 않습니다 (--model openrouter)", file=sys.stderr)
        return 2

    db_url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not db_url:
        print("::notice::SUPABASE_DB_URL이 없어 대상 그림을 읽지 않고 끝냅니다 (DB·AI 호출 없음).")
        return 0

    router: Router | None = None
    storage: FigureStorage | None = None
    if not args.dry_run:
        from .ai.profiles import ConfigError, openrouter_router

        sb_url = os.environ.get("SUPABASE_URL", "").strip()
        sb_key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        if not sb_url or not sb_key:
            print("설정 오류: SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY가 필요합니다 (그림 받기). 호출하지 않고 끝냅니다.",
                  file=sys.stderr)
            return 2
        try:
            router = openrouter_router(args.out / "_state", args.out / "_caption" / "calls.jsonl", args.profiles)
        except ConfigError as e:
            print(f"설정 오류: {e}", file=sys.stderr)
            return 2
        if not router.candidates(PURPOSE):
            print("설정 오류: profiles.json에 vision 용도 프로필이 없습니다", file=sys.stderr)
            return 2
        storage = FigureStorage(sb_url, sb_key)

    import psycopg

    try:
        with psycopg.connect(db_url, autocommit=True, connect_timeout=20, application_name="opis-edu-pipeline-caption") as conn:
            s = run(conn, event=args.event, limit=args.limit, dry_run=args.dry_run, router=router, storage=storage)
    except psycopg.Error as e:  # 연결 문자열이 메시지에 섞이지 않게 종류만 출력
        print(f"DB 오류: {type(e).__name__} (sqlstate {getattr(e, 'sqlstate', None)})", file=sys.stderr)
        return 1
    if not args.dry_run:
        print(f"합계: 대상 {s.targets}개 · 씀 {s.written}개 · 건너뜀 {len(s.skipped)}개 · 실패 {len(s.failed)}개")
        for f in s.failed:
            print(f"  실패 — {f}")
    if s.stopped:
        return 3
    return 4 if s.failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
