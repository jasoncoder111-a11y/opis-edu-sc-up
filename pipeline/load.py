"""파이프라인 실행 결과 1건을 Supabase(Postgres)에 **초안·검수 대기**로 적재한다 (04_TRD 6절 ⑥ upload).

사용: python -m pipeline.load pipeline/out/<사건ID> [--dry-run]
연결: 환경변수 SUPABASE_DB_URL (Postgres 연결 문자열, DB 소유자 권한 → RLS를 타지 않는다).
      없으면 안내만 출력하고 종료 코드 0 (Actions에서 시크릿 등록 전에도 실패하지 않게).

상태 정하기 (scenario_status):
  qa_status passed / needs_attention → status 'review' (사람 검수 대기열 /admin/scenarios에 보인다)
  그 밖(pending 등)                  → status 'draft'
  게시(published)는 사람만 한다 (review_scenario 함수). 적재는 절대 게시하지 않는다.

재적재(같은 사건·직무)와 게시본 보호 (plan_scenario):
  - 한 번도 게시 승인(reviews.decision='approve')을 받지 않은 미게시 시나리오가 있으면 그 행을 **제자리에서 교체**한다
    (id·version 유지 → 반려 기록 reviews가 그대로 이어진다). 장면·선택지·qa_runs·ai_provenance는 지우고 다시 넣는다.
    첫 승인만 받은 행(1/2, reviews.decision='first_approve')도 게시된 적이 없으므로 여기에 든다. 장면이 바뀌면
    DB 트리거(마이그레이션 026)가 그 승인을 지워, 새 내용은 다시 2명이 승인해야 게시된다.
  - 없으면(게시본만 있거나, 게시됐다가 내려간 행만 있으면) **새 행을 version = 최대 version + 1** 로 만든다.
    게시본은 건드리지 않는다. 새 버전을 사람이 게시하면 review_scenario가 이전 게시본을 내린다.
사건 구조화(타임라인·원인·조치·교훈):
  - events 행은 source_folder(=사건ID)로 찾고, 비어 있는 열(event_time·reactor_type·report_no·report_basis)만 채운다.
    없으면 status='draft' 사건으로 만든다. 사건 status는 바꾸지 않는다.
  - 표마다 그 사건의 게시 행이 하나라도 있으면 그 표는 건너뛴다(안내 출력). 아니면 미게시 행을 지우고 다시 넣는다.
  - 구조화의 qa_runs·ai_provenance(target = 사건, 한 벌)는 네 표 어디에도 게시 행이 없을 때만 교체한다.
    게시 행이 하나라도 있으면 그 기록은 게시 내용의 출처이므로 그대로 둔다(안내 출력).
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

SCENARIO_TARGET = "scenario"
STRUCTURE_TARGET = "event_structure"
STRUCTURE_TABLES = ("timeline_items", "causes", "actions", "lessons")
KST = "+09:00"  # 보고서 시각은 한국 표준시


# ---------- 순수 함수: 상태·행 매핑 ----------


def scenario_status(qa_status: str | None) -> str:
    """AI 검수루프 결과 → 콘텐츠 상태. 통과·미달 모두 사람 검수 대기('review'), 그 밖은 'draft'."""
    return "review" if qa_status in ("passed", "needs_attention") else "draft"


@dataclass(frozen=True)
class ExistingScenario:
    id: str
    version: int
    status: str
    approved: bool  # 한 번이라도 게시됐는지 (reviews approve. 1/2 승인은 first_approve라 해당 없음)


@dataclass(frozen=True)
class ScenarioPlan:
    action: str  # "replace" | "insert"
    scenario_id: str | None
    version: int
    note: str


def plan_scenario(existing: list[ExistingScenario]) -> ScenarioPlan:
    """같은 사건·직무의 기존 시나리오를 보고 교체할지 새 버전을 만들지 정한다 (게시본은 절대 교체하지 않는다)."""
    candidates = [e for e in existing if e.status != "published" and not e.approved]
    if candidates:
        c = max(candidates, key=lambda e: e.version)
        return ScenarioPlan("replace", c.id, c.version, f"미게시 초안 v{c.version}을(를) 교체")
    version = max((e.version for e in existing), default=0) + 1
    if any(e.status == "published" for e in existing):
        note = f"게시본은 그대로 두고 새 버전 v{version}으로 추가"
    elif existing:
        note = f"게시 이력이 있는 행은 그대로 두고 새 버전 v{version}으로 추가"
    else:
        note = f"새 시나리오 v{version}"
    return ScenarioPlan("insert", None, version, note)


def citation_json(c: dict[str, Any], doc_ids: dict[str, str]) -> dict[str, Any]:
    """앱 인용 {document, section?, page?} + DB 문서 id (documents.kind로 찾음)."""
    out: dict[str, Any] = {"document": c.get("document")}
    if c.get("page") is not None:
        out["page"] = c["page"]
    if c.get("section"):
        out["section"] = c["section"]
    doc_id = doc_ids.get(str(c.get("document")))
    if doc_id:
        out["document_id"] = doc_id
    return out


def scenario_row(app: dict[str, Any], *, event_uuid: str, version: int, qa_iterations: int) -> dict[str, Any]:
    qa = app.get("qaStatus", "pending")
    return {
        "event_id": event_uuid,
        "job_mode": app["jobMode"],
        "title": app["title"],
        "summary": app.get("summary"),
        "difficulty": min(5, max(1, int(app.get("difficulty") or 1))),
        "version": version,
        "status": scenario_status(qa),
        "qa_status": qa if qa in ("pending", "passed", "needs_attention") else "pending",
        "qa_iterations": qa_iterations,
        "cause_chain": list(app.get("causeChain") or []),
        "lessons": list(app.get("lessons") or []),
    }


def scene_rows(app: dict[str, Any], evidence: dict[str, list[str]], doc_ids: dict[str, str]) -> list[tuple[dict[str, Any], list[dict[str, Any]]]]:
    """장면 행과 그 선택지 행들. 상태·검수 값은 시나리오와 같게 둔다."""
    qa = app.get("qaStatus", "pending")
    status = scenario_status(qa)
    out = []
    for scene in sorted(app.get("scenes") or [], key=lambda s: s.get("seq", 0)):
        srow = {
            "seq": scene["seq"],
            "clock_label": scene.get("clockLabel"),
            "narrative": scene["narrative"],
            "question": scene.get("question") or "다음 행동은?",
            "visible_info": json.dumps(list(scene.get("visibleInfo") or []), ensure_ascii=False),
            "status": status,
            "qa_status": qa,
        }
        choices = []
        for i, c in enumerate(scene.get("choices") or [], start=1):
            choices.append({
                "seq": i,
                "label": c["label"],
                "is_best": bool(c.get("isBest")),
                "outcome_text": c.get("outcomeText"),
                "why_plausible": c.get("whyPlausible"),
                "missed_cues": c.get("missedCues"),
                "correct_action": c.get("correctAction"),
                "citations": json.dumps([citation_json(x, doc_ids) for x in c.get("citations") or []], ensure_ascii=False),
                "evidence": [str(e) for e in evidence.get(c.get("id", ""), [])][:3],
                "status": status,
                "qa_status": qa,
            })
        out.append((srow, choices))
    return out


def qa_run_row(run: dict[str, Any], target_uuid: str) -> dict[str, Any]:
    details = {k: run.get(k) for k in ("generator_profile", "evaluator_profile") if run.get(k)}
    if run.get("normalized"):
        details["normalized"] = run["normalized"]
    row = {
        "target_type": run["target_type"],
        "target_id": target_uuid,
        "iteration": int(run["iteration"]),
        "scores": json.dumps(run["scores"]) if run.get("scores") is not None else None,
        "feedback": run.get("feedback"),
        "passed": bool(run.get("passed")),
        "generator_model": run.get("generator_model"),
        "evaluator_model": run.get("evaluator_model"),
        "rule_problems": json.dumps(run.get("rule_problems") or [], ensure_ascii=False),
        "warnings": json.dumps(run.get("warnings") or [], ensure_ascii=False),
        "details": json.dumps(details, ensure_ascii=False),
    }
    if run.get("created_at"):
        row["created_at"] = run["created_at"]
    return row


def provenance_row(p: dict[str, Any], target_uuid: str) -> dict[str, Any]:
    row = {
        "target_type": p["target_type"],
        "target_id": target_uuid,
        "model": p.get("model"),
        "profile_name": p.get("profile"),
        "purpose": p.get("purpose"),
        "models_used": list(p.get("models_used") or []),
        "source_refs": json.dumps(p.get("source_refs") or [], ensure_ascii=False),
        "prompt_version": json.dumps(p.get("prompt_version") or {}, ensure_ascii=False, sort_keys=True),
        "qa_iterations": int(p.get("qa_iterations") or 0),
        "qa_scores": json.dumps(p["qa_scores"]) if p.get("qa_scores") is not None else None,
    }
    if p.get("generated_at"):
        row["generated_at"] = p["generated_at"]
    return row


EVENT_FILL_COLUMNS = ("event_time", "reactor_type", "report_no", "report_basis")


def event_fill(metadata: dict[str, Any], existing: dict[str, Any]) -> dict[str, Any]:
    """기존 events 행에서 비어 있는 열만 구조화 메타로 채운다 (제목·날짜·상태 등 원천 값은 건드리지 않는다)."""
    out = {}
    for col in EVENT_FILL_COLUMNS:
        v = metadata.get(col)
        if existing.get(col) in (None, "") and v not in (None, ""):
            out[col] = v
    return out


def event_insert_row(metadata: dict[str, Any], event_id: str) -> dict[str, Any]:
    return {
        "source_folder": event_id,
        "event_date": metadata["event_date"],
        "event_time": metadata.get("event_time"),
        "unit": metadata["unit"],
        "title": metadata["title"],
        "ines_grade": int(metadata.get("ines_grade") or 0),
        "safety_culture_upgrade": bool(metadata.get("safety_culture_upgrade")),
        "reactor_type": metadata.get("reactor_type"),
        "report_no": metadata.get("report_no"),
        "agenda_no": metadata.get("agenda_no"),
        "report_basis": metadata.get("report_basis"),
        "status": "draft",
    }


def _first_page(item: dict[str, Any]) -> int | None:
    for c in item.get("citations") or []:
        if isinstance(c.get("page"), int):
            return c["page"]
    return None


def occurred_at(date: str | None, time_label: str | None) -> str | None:
    """'2025-09-18' + '18:20~18:41' → '2025-09-18T18:20:00+09:00' (범위면 시작 시각). 초가 있으면 초까지."""
    if not date:
        return None
    m = re.match(r"(\d{1,2}):(\d{2})(?::(\d{2}))?", time_label or "")
    if not m:
        return None
    return f"{date}T{int(m.group(1)):02d}:{m.group(2)}:{m.group(3) or '00'}{KST}"


def structure_rows(structured: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    """구조화 JSON → 표별 행 (event_id는 적재 때 붙인다)."""
    qa = structured.get("qa_status", "pending")
    common = {"status": scenario_status(qa), "qa_status": qa, "qa_iterations": int(structured.get("qa_iterations") or 0)}
    return {
        "timeline_items": [{
            "seq": t["seq"],
            "occurred_at": occurred_at(t.get("date"), t.get("time_label")),
            "actor": t.get("actor"),
            "description": t["description"],
            "is_decision_point": bool(t.get("is_decision_point")),
            "source_page": _first_page(t),
            **common,
        } for t in structured.get("timeline") or []],
        "causes": [{
            "level": c["level"],
            "description": c["description"],
            "analyst": c["analyst"],
            "cause_tags": list(c.get("cause_tags") or []),
            "source_page": _first_page(c),
            **common,
        } for c in structured.get("causes") or []],
        "actions": [{
            "term": a["term"],
            "description": a["description"],
            "due_text": a.get("due_text"),
            **common,
        } for a in structured.get("actions") or []],
        "lessons": [{
            "text": lesson["text"],
            "cause_tags": list(lesson.get("cause_tags") or []),
            "job_modes": list(lesson.get("job_modes") or []),
            **common,
        } for lesson in structured.get("lessons") or []],
    }


# ---------- 실행 결과 폴더 읽기 ----------


@dataclass
class RunOutput:
    event_id: str
    structured: dict[str, Any] | None
    scenarios: dict[str, dict[str, Any]]  # job_mode → 앱 Scenario JSON
    evidence: dict[str, dict[str, list[str]]]  # job_mode → 선택지 id → 원문 발췌
    qa_runs: list[dict[str, Any]]
    provenance: list[dict[str, Any]]
    notes: list[str] = field(default_factory=list)


def _read(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def read_output(out: Path) -> RunOutput:
    run = _read(out / "run.json") or {}
    structured = _read(out / "structured.json")
    event_id = run.get("event_id") or (structured or {}).get("event_id") or out.name
    scenarios: dict[str, dict[str, Any]] = {}
    evidence: dict[str, dict[str, list[str]]] = {}
    notes: list[str] = []
    sdir = out / "scenarios"
    if sdir.exists():
        for p in sorted(sdir.glob("*.json")):
            if p.name.count(".") > 1:  # .anchors.json / .evidence.json / .invalid.json
                if p.name.endswith(".invalid.json"):
                    notes.append(f"{p.name}: 스키마를 통과하지 못한 시나리오라 적재하지 않음")
                continue
            app = _read(p)
            scenarios[app["jobMode"]] = app
            evidence[app["jobMode"]] = _read(sdir / f"{p.stem}.evidence.json") or {}
    return RunOutput(event_id, structured, scenarios, evidence,
                     _read(out / "qa_runs.json") or [], _read(out / "provenance.json") or [], notes)


# ---------- DB 적재 ----------


def _insert(cur: Any, table: str, row: dict[str, Any], returning: str | None = "id") -> Any:
    cols = list(row)
    sql = f"insert into public.{table} ({', '.join(cols)}) values ({', '.join(['%s'] * len(cols))})"
    if returning:
        sql += f" returning {returning}"
    cur.execute(sql, [row[c] for c in cols])
    return cur.fetchone()[0] if returning else None


def _replace_records(cur: Any, target_type: str, target_uuid: str, pipeline_id: str, data: RunOutput) -> tuple[int, int]:
    """그 대상의 qa_runs·ai_provenance를 지우고 이번 실행 기록으로 다시 넣는다."""
    cur.execute("delete from public.qa_runs where target_type = %s and target_id = %s", (target_type, target_uuid))
    cur.execute("delete from public.ai_provenance where target_type = %s and target_id = %s", (target_type, target_uuid))
    runs = [r for r in data.qa_runs if r.get("target_type") == target_type and r.get("target_id") == pipeline_id]
    provs = [p for p in data.provenance if p.get("target_type") == target_type and p.get("target_id") == pipeline_id]
    for r in runs:
        _insert(cur, "qa_runs", qa_run_row(r, target_uuid), returning=None)
    for p in provs:
        _insert(cur, "ai_provenance", provenance_row(p, target_uuid), returning=None)
    return len(runs), len(provs)


def _event(cur: Any, data: RunOutput, log: list[str]) -> str | None:
    cur.execute(
        "select id, status, " + ", ".join(EVENT_FILL_COLUMNS) + " from public.events where source_folder = %s",
        (data.event_id,),
    )
    row = cur.fetchone()
    meta = (data.structured or {}).get("metadata") or {}
    if row:
        existing = dict(zip(("id", "status", *EVENT_FILL_COLUMNS), row))
        fill = event_fill(meta, existing)
        if fill:
            sets = ", ".join(f"{k} = %s" for k in fill)
            cur.execute(f"update public.events set {sets} where id = %s", [*fill.values(), existing["id"]])
            log.append(f"사건: 빈 열 채움 {sorted(fill)}")
        return str(existing["id"])
    if not meta:
        log.append(f"사건 {data.event_id}이(가) DB에 없고 구조화 메타도 없어 적재를 건너뜀")
        return None
    new_id = _insert(cur, "events", event_insert_row(meta, data.event_id))
    log.append(f"사건: DB에 없어 초안(draft) 사건으로 추가 {data.event_id}")
    return str(new_id)


def _structure(cur: Any, event_uuid: str, data: RunOutput, log: list[str]) -> None:
    if not data.structured:
        log.append("구조화: structured.json 없음 → 건너뜀")
        return
    rows = structure_rows(data.structured)
    loaded, protected = [], []
    # 게시 행을 세기 전에 그 사건의 네 표 행을 잠근다 (review_structure와 같은 표 순서 → 교착 없음).
    # 잠그지 않으면 세고 지우는 사이에 /admin/structure 게시가 끼어들어 게시한 행을 지울 수 있다.
    # 게시가 먼저 잡았으면 끝날 때까지 기다렸다가 게시 행으로 세어 보호한다.
    for table in STRUCTURE_TABLES:
        cur.execute(f"select 1 from public.{table} where event_id = %s for update", (event_uuid,))
    for table in STRUCTURE_TABLES:
        cur.execute(f"select count(*) from public.{table} where event_id = %s and status = 'published'", (event_uuid,))
        if cur.fetchone()[0]:
            log.append(f"구조화 {table}: 게시된 행이 있어 건너뜀 (게시본 보호)")
            protected.append(table)
            continue
        cur.execute(f"delete from public.{table} where event_id = %s", (event_uuid,))
        for r in rows[table]:
            _insert(cur, table, {"event_id": event_uuid, **r}, returning=None)
        loaded.append(f"{table} {len(rows[table])}")
    if not loaded:
        return
    summary = f"구조화: {', '.join(loaded)} (status={scenario_status(data.structured.get('qa_status'))}"
    if protected:
        # 출처·검수 기록은 사건당 한 벌(target = 사건)이라 게시 행이 기대는 기록과 새 초안의 기록을 함께 둘 수 없다.
        # 학습 화면 ⓘ 패널이 게시 내용 아래에 이 기록을 보여 주므로 게시 행이 있는 동안은 그대로 둔다.
        log.append(f"{summary}, 검수 기록·출처는 그대로)")
        log.append(f"구조화 출처·검수 기록을 바꾸지 않음: 게시된 행({', '.join(protected)})이 기존 기록을 쓰고 있음."
                   " 이번 실행의 기록까지 적재하려면 /admin/structure에서 게시본을 내린 뒤 다시 적재")
        return
    n_runs, _ = _replace_records(cur, STRUCTURE_TARGET, event_uuid, data.event_id, data)
    log.append(f"{summary}, 검수 기록 {n_runs}회차)")


def _doc_ids(cur: Any, event_uuid: str) -> dict[str, str]:
    cur.execute("select kind, id from public.documents where event_id = %s", (event_uuid,))
    return {k: str(i) for k, i in cur.fetchall()}


def _scenario(cur: Any, event_uuid: str, mode: str, app: dict[str, Any], data: RunOutput, doc_ids: dict[str, str], log: list[str]) -> None:
    cur.execute(
        """select s.id, s.version, s.status,
                  exists (select 1 from public.reviews r
                          where r.target_type = %s and r.target_id = s.id and r.decision = 'approve')
           from public.scenarios s where s.event_id = %s and s.job_mode = %s for update of s""",
        (SCENARIO_TARGET, event_uuid, mode),
    )
    existing = [ExistingScenario(str(i), v, st, ap) for i, v, st, ap in cur.fetchall()]
    plan = plan_scenario(existing)
    pipeline_id = app["id"]
    iterations = max((int(r.get("iteration", 0)) for r in data.qa_runs
                      if r.get("target_type") == SCENARIO_TARGET and r.get("target_id") == pipeline_id), default=0)
    row = scenario_row(app, event_uuid=event_uuid, version=plan.version, qa_iterations=iterations)
    if plan.action == "replace":
        sid = plan.scenario_id
        sets = ", ".join(f"{k} = %s" for k in row)
        cur.execute(f"update public.scenarios set {sets}, reviewed_at = null where id = %s", [*row.values(), sid])
        cur.execute("delete from public.scenes where scenario_id = %s", (sid,))  # 선택지는 cascade
    else:
        sid = str(_insert(cur, "scenarios", row))
    n_choices = 0
    for srow, choices in scene_rows(app, data.evidence.get(mode, {}), doc_ids):
        scene_id = _insert(cur, "scenes", {"scenario_id": sid, **srow})
        for c in choices:
            _insert(cur, "choices", {"scene_id": scene_id, **c}, returning=None)
        n_choices += len(choices)
    n_runs, _ = _replace_records(cur, SCENARIO_TARGET, sid, pipeline_id, data)
    log.append(f"시나리오 {mode}: {plan.note} · status={row['status']} · qa={row['qa_status']}"
               f" · 장면 {len(app.get('scenes') or [])} · 선택지 {n_choices} · 검수 기록 {n_runs}회차")


def load(conn: Any, data: RunOutput) -> list[str]:
    """한 트랜잭션으로 적재한다 (실패하면 아무것도 남기지 않는다). 진행 기록 줄을 돌려준다."""
    log: list[str] = list(data.notes)
    with conn.transaction(), conn.cursor() as cur:
        event_uuid = _event(cur, data, log)
        if event_uuid is None:
            return log
        _structure(cur, event_uuid, data, log)
        doc_ids = _doc_ids(cur, event_uuid)
        for mode, app in data.scenarios.items():
            _scenario(cur, event_uuid, mode, app, data, doc_ids, log)
        if not data.scenarios:
            log.append("시나리오: 적재할 파일 없음")
    return log


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.load", description="실행 결과를 Supabase에 초안·검수 대기로 적재")
    ap.add_argument("out_dir", help="pipeline/out/<사건ID>")
    ap.add_argument("--dry-run", action="store_true", help="DB에 쓰지 않고 읽은 내용만 요약")
    args = ap.parse_args(argv)
    out = Path(args.out_dir)
    if not out.is_dir():
        print(f"출력 폴더가 없습니다: {out}", file=sys.stderr)
        return 2
    data = read_output(out)
    if args.dry_run:
        modes = ", ".join(f"{m} {a.get('qaStatus')}→{scenario_status(a.get('qaStatus'))}" for m, a in data.scenarios.items())
        print(f"[{data.event_id}] 구조화: {'있음' if data.structured else '없음'} · 시나리오: {modes or '없음'}"
              f" · 검수 기록 {len(data.qa_runs)} · 출처 {len(data.provenance)}")
        return 0
    url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not url:
        print("::notice::SUPABASE_DB_URL이 없어 DB 적재를 건너뜁니다 (저장소 Secret 등록 후 적재됩니다).")
        return 0
    import psycopg  # 적재할 때만 필요 (테스트·생성 단계는 psycopg 없이 돈다)

    try:
        with psycopg.connect(url, autocommit=True, connect_timeout=20, application_name="opis-edu-pipeline-load") as conn:
            log = load(conn, data)
    except psycopg.Error as e:  # 연결 문자열·비밀번호가 메시지에 섞이지 않게 종류만 출력
        print(f"DB 적재 실패: {type(e).__name__} (sqlstate {getattr(e, 'sqlstate', None)})", file=sys.stderr)
        return 1
    print(f"[{data.event_id}] DB 적재 완료")
    for line in log:
        print(f"  {line}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
