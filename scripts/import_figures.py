#!/usr/bin/env python3
"""OPIS 이미지 저장소(GCS) → Supabase 그림 가져오기 (Cloud Shell에서 1회 실행용)

하는 일
  1. Supabase의 사건 목록(events)을 읽는다.
  2. GCS 버킷 images/ 의 파일명(YYYY-MM-DD_사건명_p쪽_img번호.ext)을 사건과 맞춘다.
  3. system_metadata 의 제외 목록은 빼고, 회전·OCR 정보는 함께 기록한다.
  4. --apply 일 때만 Supabase Storage 비공개 버킷 figures 에 올리고 public.figures 에 기록한다.
     (기본은 미리보기: 아무것도 올리지 않고 사건별 개수만 보여준다)

필요
  - gcloud 로그인(Cloud Shell은 이미 되어 있음)과 GCS 버킷 읽기 권한
  - 환경변수 SUPABASE_SERVICE_ROLE_KEY (Supabase 대시보드 > Project Settings > API Keys 의
    secret 키 또는 service_role 키). 채팅·파일에 남기지 말고 `read -s` 로 입력한다.
  - 표준 라이브러리만 사용 (pip 설치 불필요)

예시
  read -s SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY
  python3 scripts/import_figures.py            # 미리보기
  python3 scripts/import_figures.py --inspect  # 메타데이터 파일 구조 확인
  python3 scripts/import_figures.py --apply    # 실제 업로드
재실행해도 같은 파일은 덮어쓰기만 한다(source_name 기준).
"""
from __future__ import annotations

import argparse
import difflib
import hashlib
import json
import mimetypes
import os
import re
import subprocess
import sys
import tempfile
import urllib.error
import urllib.request
from collections import defaultdict
from pathlib import Path

DEFAULT_URL = "https://wgiaktonmvdsegkciyuz.supabase.co"
DEFAULT_GCS = "opis-assets-data-2026"
IMAGE_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp")
# 앞에 분류가 붙은 이름도 있다: "전기 결함_2024-03-19_월성3호기 ..._p21_img0.jpeg"
NAME_RE = re.compile(r"^(?:(.+?)_)?(\d{4}-\d{2}-\d{2})_(.+)_p(\d+)_img(\d+)\.([A-Za-z0-9]+)$")


# ---------------------------------------------------------------- 공통 유틸
def norm(text: str) -> str:
    """공백·괄호·구두점을 빼고 비교한다."""
    return re.sub(r"[\s()\[\]'\"·.,_\-]", "", text or "").lower()


def basename(path: str) -> str:
    return path.rstrip("/").rsplit("/", 1)[-1]


def is_image(s: str) -> bool:
    return isinstance(s, str) and s.lower().endswith(IMAGE_EXT)


def parse_name(name: str):
    m = NAME_RE.match(name)
    if not m:
        return None
    category, date, title, page, img, ext = m.groups()
    return {"category": category, "date": date, "title": title, "page": int(page), "img": int(img),
            "ext": ext.lower()}


# ---------------------------------------------------------------- 메타데이터 해석
# 파일 구조가 정해져 있지 않아도 동작하도록, 이미지 파일명이 나오는 곳을 넓게 찾는다.
def collect_image_names(obj) -> set[str]:
    found: set[str] = set()
    if isinstance(obj, dict):
        for k, v in obj.items():
            if is_image(k):
                found.add(basename(k))
            found |= collect_image_names(v)
    elif isinstance(obj, list):
        for v in obj:
            found |= collect_image_names(v)
    elif is_image(obj):
        found.add(basename(obj))
    return found


def _name_of(d: dict):
    for key in ("filename", "file_name", "name", "file", "image", "path", "image_path", "gcs_path"):
        if is_image(d.get(key)):
            return basename(d[key])
    return None


def collect_values(obj, value_keys: tuple[str, ...]) -> dict[str, object]:
    """{파일명: 값} 을 찾는다. 값은 숫자/문자열 또는 value_keys 중 하나를 가진 dict."""
    out: dict[str, object] = {}

    def pick(v):
        if isinstance(v, dict):
            for key in value_keys:
                if key in v:
                    return v[key]
            return None
        return v

    def walk(o):
        if isinstance(o, dict):
            name = _name_of(o)
            if name:
                val = pick(o)
                if val is not None:
                    out[name] = val
            for k, v in o.items():
                if is_image(k):
                    val = pick(v)
                    if val is not None and not isinstance(val, (dict, list)):
                        out[basename(k)] = val
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)

    walk(obj)
    return out


def to_rotation(v) -> int:
    try:
        deg = int(round(float(v))) % 360
    except (TypeError, ValueError):
        return 0
    return min((0, 90, 180, 270), key=lambda r: min(abs(deg - r), 360 - abs(deg - r)))


def to_text(v) -> str | None:
    if isinstance(v, str):
        return v.strip() or None
    if isinstance(v, list):
        parts = [p if isinstance(p, str) else (p.get("text") if isinstance(p, dict) else None) for p in v]
        joined = "\n".join(p for p in parts if p)
        return joined.strip() or None
    return None


# ---------------------------------------------------------------- 사건 매칭
def match_event(info: dict, events_by_date: dict[str, list[dict]]):
    """같은 날짜 사건 중 제목·호기가 맞는 사건을 고른다. 못 고르면 (None, 이유)."""
    cands = events_by_date.get(info["date"], [])
    if not cands:
        return None, "날짜 없음"
    if len(cands) == 1:
        return cands[0], None
    t = norm(info["title"])
    hits = [e for e in cands if norm(e["title"]) in t or t in norm(e["title"])]
    if len(hits) != 1:
        hits = [e for e in cands if norm(e["unit"]) in t]
    if len(hits) == 1:
        return hits[0], None
    scored = sorted(cands, key=lambda e: difflib.SequenceMatcher(None, t, norm(e["title"])).ratio(), reverse=True)
    best = difflib.SequenceMatcher(None, t, norm(scored[0]["title"])).ratio()
    second = difflib.SequenceMatcher(None, t, norm(scored[1]["title"])).ratio()
    if best - second >= 0.15:
        return scored[0], None
    return None, "같은 날짜 사건 구분 불가"


def storage_path(event_id: str, info: dict, source_name: str) -> str:
    # Storage 키는 영문·숫자로 (한글 파일명은 source_name 컬럼에 보존)
    short = hashlib.sha1(source_name.encode("utf-8")).hexdigest()[:8]
    ext = "jpg" if info["ext"] == "jpeg" else info["ext"]
    return f"{event_id}/p{info['page']:03d}_img{info['img']:02d}_{short}.{ext}"


# ---------------------------------------------------------------- 외부 호출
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
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
                return json.loads(data) if data else None
        except urllib.error.HTTPError as e:
            raise RuntimeError(f"{method} {path} → {e.code}: {e.read().decode('utf-8', 'replace')[:300]}") from None

    def events(self) -> list[dict]:
        return self.request("GET", "/rest/v1/events?select=id,event_date,unit,title&order=event_date")

    def upload(self, path: str, data: bytes, content_type: str):
        self.request("POST", f"/storage/v1/object/figures/{path}", data,
                     {"Content-Type": content_type, "x-upsert": "true"})

    def upsert_figures(self, rows: list[dict]):
        self.request("POST", "/rest/v1/figures?on_conflict=source_name", json.dumps(rows).encode("utf-8"),
                     {"Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=minimal"})


def gcloud(*args: str) -> str:
    return subprocess.run(["gcloud", "storage", *args], check=True, capture_output=True, text=True).stdout


def read_json(bucket: str, name: str):
    try:
        raw = gcloud("cat", f"gs://{bucket}/system_metadata/{name}")
    except subprocess.CalledProcessError:
        print(f"  (없음) {name}")
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return [json.loads(line) for line in raw.splitlines() if line.strip()]


def describe(obj, depth: int = 0, limit: int = 3) -> str:
    pad = "  " * depth
    if isinstance(obj, dict):
        keys = list(obj.keys())
        lines = [f"{pad}dict({len(keys)}개 키) 예: {keys[:limit]}"]
        if keys and depth < 2:
            lines.append(describe(obj[keys[0]], depth + 1))
        return "\n".join(lines)
    if isinstance(obj, list):
        lines = [f"{pad}list({len(obj)}개)"]
        if obj and depth < 2:
            lines.append(describe(obj[0], depth + 1))
        return "\n".join(lines)
    return f"{pad}{type(obj).__name__}"


# ---------------------------------------------------------------- 실행
def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--apply", action="store_true", help="실제로 업로드하고 기록한다 (기본: 미리보기)")
    ap.add_argument("--inspect", action="store_true", help="메타데이터 파일 구조만 보여준다")
    ap.add_argument("--status", default="draft", choices=["draft", "review", "published"],
                    help="figures 행의 상태 (기본 draft: 검수 후 게시)")
    ap.add_argument("--bucket", default=os.environ.get("GCS_BUCKET", DEFAULT_GCS))
    ap.add_argument("--url", default=os.environ.get("SUPABASE_URL", DEFAULT_URL))
    args = ap.parse_args()

    print(f"GCS 메타데이터 읽는 중: gs://{args.bucket}/system_metadata/")
    excluded_raw = read_json(args.bucket, "excluded_images.json")
    rotations_raw = read_json(args.bucket, "image_rotations.json")
    ocr_raw = read_json(args.bucket, "image_ocr_index.json")
    if args.inspect:
        for label, obj in (("excluded_images", excluded_raw), ("image_rotations", rotations_raw),
                           ("image_ocr_index", ocr_raw)):
            print(f"\n[{label}]\n{describe(obj) if obj is not None else '없음'}")
        return 0

    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    if not key:
        print("SUPABASE_SERVICE_ROLE_KEY 가 없어요. `read -s SUPABASE_SERVICE_ROLE_KEY && export SUPABASE_SERVICE_ROLE_KEY` 후 다시 실행하세요.")
        return 1
    sb = Supabase(args.url, key)

    excluded = collect_image_names(excluded_raw) if excluded_raw is not None else set()
    rotations = {k: to_rotation(v) for k, v in collect_values(rotations_raw, ("rotation", "angle", "degrees", "deg")).items()} if rotations_raw is not None else {}
    ocr = {k: t for k, v in collect_values(ocr_raw, ("text", "ocr_text", "ocr", "content")).items() if (t := to_text(v))} if ocr_raw is not None else {}
    print(f"  제외 {len(excluded)}개 · 회전 {sum(1 for r in rotations.values() if r)}개 · OCR {len(ocr)}개")

    events = sb.events()
    by_date: dict[str, list[dict]] = defaultdict(list)
    for e in events:
        by_date[e["event_date"]].append(e)
    print(f"Supabase 사건 {len(events)}건")

    print(f"GCS 이미지 목록 읽는 중: gs://{args.bucket}/images/")
    listing = [line.strip() for line in gcloud("ls", f"gs://{args.bucket}/images/").splitlines() if is_image(line.strip())]
    print(f"  전체 이미지 {len(listing)}개")

    picked, skipped, seen, odd = [], defaultdict(int), set(), []
    for uri in listing:
        name = basename(uri)
        info = parse_name(name)
        if not info:
            skipped["이름 형식 다름"] += 1
            if len(odd) < 10:
                odd.append(name)
            continue
        if info["date"] not in by_date:
            continue  # 교육 대상 35건이 아닌 사건
        if name in excluded:
            skipped["제외 목록"] += 1
            continue
        event, why = match_event(info, by_date)
        if not event:
            skipped[why] += 1
            print(f"  ! 매칭 실패({why}): {name}")
            continue
        key = (event["id"], norm(info["title"]), info["page"], info["img"])
        if key in seen:  # 분류 유무만 다른 같은 그림
            skipped["중복"] += 1
            continue
        seen.add(key)
        picked.append((uri, name, info, event))

    per_event = defaultdict(int)
    for _, _, _, e in picked:
        per_event[e["id"]] += 1
    print("\n사건별 그림 수")
    for e in events:
        print(f"  {per_event.get(e['id'], 0):4d}  {e['event_date']} {e['unit']}")
    print(f"\n가져올 그림 {len(picked)}개 · 건너뜀 {dict(skipped)}")
    if odd:
        print("이름 형식이 다른 파일 예:")
        for n in odd:
            print(f"  - {n}")
    no_fig = [e for e in events if not per_event.get(e["id"])]
    if no_fig:
        print(f"그림이 없는 사건 {len(no_fig)}건 (파일명 날짜가 다를 수 있어요)")

    if not args.apply:
        print("\n미리보기만 했어요. 올리려면 --apply 를 붙여 다시 실행하세요.")
        return 0

    done = 0
    with tempfile.TemporaryDirectory() as tmp:
        for i in range(0, len(picked), 50):
            chunk = picked[i:i + 50]
            gcloud("cp", *[u for u, _, _, _ in chunk], tmp + "/")
            rows = []
            for uri, name, info, event in chunk:
                path = storage_path(event["id"], info, name)
                data = (Path(tmp) / name).read_bytes()
                ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
                sb.upload(path, data, ctype)
                rows.append({
                    "event_id": event["id"], "page": info["page"], "figure_no": f"p{info['page']}-img{info['img']}",
                    "storage_path": path, "source_name": name, "rotation": rotations.get(name, 0),
                    "ocr_text": ocr.get(name), "status": args.status,
                })
                (Path(tmp) / name).unlink()
            sb.upsert_figures(rows)
            done += len(chunk)
            print(f"  {done}/{len(picked)} 업로드")
    print(f"\n완료: 그림 {done}개를 figures 에 기록했어요 (상태 {args.status}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
