#!/usr/bin/env python3
"""저장소 원문 PDF(data/reports) → Supabase 비공개 버킷 documents 올리기 (T1.8, 담당자 1회 실행용)

하는 일
  1. Supabase의 문서 목록(documents: event_id, kind, storage_path)을 읽는다.
  2. storage_path(`reports/<연도>/<폴더>/<파일>.pdf`)에 해당하는 저장소 파일 data/<storage_path> 를 찾는다.
  3. --apply 일 때만 버킷 documents 의 `<event_id>/<kind>.pdf` 키로 올린다 (같은 키는 덮어쓴다).
     (기본은 미리보기: 아무것도 올리지 않고 올릴 파일·없는 파일 수만 보여준다)
  Storage 키는 한글을 받지 않아 storage_path 를 그대로 키로 쓰지 않는다 (마이그레이션 029, src/domain/reportSource.ts 와 같은 규칙).
  DB 는 읽기만 한다 (documents 행을 바꾸지 않는다).

필요
  - 마이그레이션 20261212000029_document_storage.sql 적용 (버킷·정책·service_role 읽기 권한)
  - 환경변수 SUPABASE_SERVICE_ROLE_KEY (Supabase 대시보드 > Project Settings > API Keys 의
    secret 키 또는 service_role 키). 채팅·파일에 남기지 말고 `read -s` 로 입력한다.
  - 표준 라이브러리만 사용 (pip 설치 불필요). 저장소 루트에서 실행한다.

예시
  read -s SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY
  python3 scripts/import_documents.py                       # 미리보기
  python3 scripts/import_documents.py --only 2025-09-19_월성2호기   # 한 사건만 미리보기
  python3 scripts/import_documents.py --apply               # 실제 업로드
재실행해도 같은 키를 덮어쓰기만 한다.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_URL = "https://wgiaktonmvdsegkciyuz.supabase.co"
BUCKET = "documents"
KINDS = ("investigation", "grade")
MAX_BYTES = 50 * 1024 * 1024  # 버킷 file_size_limit (029)
REPO_ROOT = Path(__file__).resolve().parent.parent


def object_key(event_id: str, kind: str) -> str:
    """버킷 안 객체 이름. src/domain/reportSource.ts documentObjectKey 와 같다."""
    return f"{event_id}/{kind}.pdf"


def local_file(storage_path: str, data_dir: Path) -> Path | None:
    """documents.storage_path → 저장소 파일 경로. `reports/` 아래가 아니거나 data 밖으로 나가면 None."""
    rel = Path(storage_path)
    if rel.is_absolute() or ".." in rel.parts or not rel.parts or rel.parts[0] != "reports" or rel.suffix.lower() != ".pdf":
        return None
    return data_dir / rel


def plan(rows: list[dict], data_dir: Path, only: str | None = None):
    """올릴 것 [(키, 파일, 행)] 과 건너뛸 것 [(이유, 행)]"""
    picked, skipped = [], []
    for row in rows:
        folder = (row.get("events") or {}).get("source_folder")
        if only and folder != only:
            continue
        if row.get("kind") not in KINDS:
            skipped.append(("종류 다름", row))
            continue
        path = local_file(row.get("storage_path") or "", data_dir)
        if path is None:
            skipped.append(("경로 형식 다름", row))
        elif not path.is_file():
            skipped.append(("저장소에 파일 없음", row))
        elif path.stat().st_size > MAX_BYTES:
            skipped.append(("50MB 초과", row))
        else:
            picked.append((object_key(row["event_id"], row["kind"]), path, row))
    return picked, skipped


class Supabase:
    def __init__(self, url: str, key: str):
        self.url = url.rstrip("/")
        self.headers = {"apikey": key}
        if not key.startswith("sb_"):  # 예전 JWT 형식 service_role 키
            self.headers["Authorization"] = f"Bearer {key}"

    def request(self, method: str, path: str, body: bytes | None = None, headers: dict | None = None):
        req = urllib.request.Request(self.url + path, data=body, method=method,
                                     headers={**self.headers, **(headers or {})})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = r.read()
                return json.loads(data) if data else None
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"{method} {path} → {e.code}: {e.read().decode('utf-8', 'replace')[:300]}") from None

    def documents(self) -> list[dict]:
        return self.request("GET", "/rest/v1/documents?select=event_id,kind,storage_path,events(source_folder)"
                                   "&order=storage_path")

    def upload(self, key: str, data: bytes):
        self.request("POST", f"/storage/v1/object/{BUCKET}/{urllib.parse.quote(key)}", data,
                     {"Content-Type": "application/pdf", "x-upsert": "true"})


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="실제로 업로드한다 (기본: 미리보기)")
    ap.add_argument("--only", help="이 사건 폴더(events.source_folder)만")
    ap.add_argument("--data", default=str(REPO_ROOT / "data"), help="저장소 data 폴더 (기본: 저장소 루트의 data)")
    ap.add_argument("--url", default=os.environ.get("SUPABASE_URL", DEFAULT_URL))
    args = ap.parse_args()

    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not key:
        print("SUPABASE_SERVICE_ROLE_KEY 가 없어요. `read -s SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY` 후 다시 실행하세요.")
        return 1
    sb = Supabase(args.url, key)

    rows = sb.documents()
    print(f"Supabase 문서 {len(rows)}개")
    picked, skipped = plan(rows, Path(args.data), args.only)
    total = sum(p.stat().st_size for _, p, _ in picked)
    print(f"올릴 파일 {len(picked)}개 ({total / 1024 / 1024:.1f}MB) · 건너뜀 {len(skipped)}개")
    for why, row in skipped:
        print(f"  ! {why}: {row.get('storage_path')}")

    if not args.apply:
        for k, p, _ in picked[:5]:
            print(f"  예: {p.relative_to(Path(args.data))} → {BUCKET}/{k}")
        print("\n미리보기만 했어요. 올리려면 --apply 를 붙여 다시 실행하세요.")
        return 0

    for i, (k, p, _) in enumerate(picked, 1):
        sb.upload(k, p.read_bytes())
        print(f"  {i}/{len(picked)} {k}")
    print(f"\n완료: 원문 PDF {len(picked)}개를 버킷 {BUCKET} 에 올렸어요.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
