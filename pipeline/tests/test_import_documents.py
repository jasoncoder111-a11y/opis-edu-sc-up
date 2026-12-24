"""scripts/import_documents.py (T1.8 원문 PDF 버킷 올리기) 계획 로직. 네트워크 없이 파일 선택만 시험한다."""
import importlib.util
from pathlib import Path

_SPEC = importlib.util.spec_from_file_location(
    "import_documents", Path(__file__).resolve().parents[2] / "scripts" / "import_documents.py")
mod = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(mod)


def _row(event_id, kind, path, folder="2025-09-19_월성2호기"):
    return {"event_id": event_id, "kind": kind, "storage_path": path, "events": {"source_folder": folder}}


def test_object_key_is_ascii_event_and_kind():
    assert mod.object_key("e1", "investigation") == "e1/investigation.pdf"


def test_local_file_rejects_paths_outside_reports(tmp_path):
    assert mod.local_file("reports/2025/a/a_조사보고서.pdf", tmp_path) == tmp_path / "reports/2025/a/a_조사보고서.pdf"
    for bad in ("", "../secret.pdf", "reports/../../x.pdf", "/etc/x.pdf", "figures/a.pdf", "reports/2025/a/a.txt"):
        assert mod.local_file(bad, tmp_path) is None, bad


def test_plan_picks_existing_files_and_reports_skips(tmp_path):
    f = tmp_path / "reports/2025/a/a_조사보고서.pdf"
    f.parent.mkdir(parents=True)
    f.write_bytes(b"%PDF-1.4")
    rows = [
        _row("e1", "investigation", "reports/2025/a/a_조사보고서.pdf"),
        _row("e1", "grade", "reports/2025/a/a_등급평가.pdf"),
        _row("e2", "other", "reports/2025/b/b.pdf"),
        _row("e3", "grade", "../x.pdf"),
    ]
    picked, skipped = mod.plan(rows, tmp_path)
    assert [(k, p) for k, p, _ in picked] == [("e1/investigation.pdf", f)]
    assert sorted(why for why, _ in skipped) == sorted(["저장소에 파일 없음", "종류 다름", "경로 형식 다름"])


def test_plan_only_filters_by_folder(tmp_path):
    rows = [_row("e1", "grade", "reports/x.pdf", folder="A"), _row("e2", "grade", "reports/y.pdf", folder="B")]
    _, skipped = mod.plan(rows, tmp_path, only="B")
    assert [r["event_id"] for _, r in skipped] == ["e2"]
