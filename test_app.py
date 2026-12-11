import io
import os
import tempfile

os.environ["CF_WORKSPACE"] = tempfile.mkdtemp()
os.environ.pop("GEMINI_API_KEY", None)

import docx
import fitz
import pytest
from fastapi.testclient import TestClient

import agent as a
import app as web
from safety import SafetyCheckpoint, SafetyError

TEXT = open("samples/notice.txt", encoding="utf-8").read().replace("2026", "2099")
P = {"name": "Test Student", "degree": "B.Tech", "department": "CSE", "cgpa": 8.0, "backlogs": 0, "skills": ["Python"]}
c = TestClient(web.app)


def start(user, text=TEXT, profile=P):
    c.put("/api/profile", json=profile, headers={"x-user": user})
    return a.create(user, text)


def test_end_to_end_and_approval():
    c.put("/api/profile", json=P, headers={"x-user": "u1"})
    wf = c.post("/api/documents", files={"file": ("n.txt", TEXT)}, headers={"x-user": "u1"}).json()["id"]
    w = a.get(wf, "u1")
    d = a.folder("u1", wf)
    assert w["status"] == "waiting_approval" and w["state"]["decision"]["verdict"] == "eligible"
    assert all((d / f).exists() for f in ("checklist.md", "deadline.ics", "draft.txt", "report.md"))
    assert not (d / "outbox.eml").exists()
    assert a.q("SELECT 1 x FROM audit WHERE wf=? AND status='rejected'", wf)
    assert not a.decide(wf, "intruder", True)
    assert a.decide(wf, "u1", True) and (d / "outbox.eml").exists() and not a.decide(wf, "u1", True)


def test_pdf_and_unknowns():
    doc = fitz.open()
    doc.new_page().insert_text((72, 72), "Company: Acme\nRole: Analyst")
    n = a.extract(web.read("x.pdf", doc.tobytes()))
    assert n["company"]["value"] == "Acme" and n["salary"]["value"] == "unknown"
    assert a.eligibility(n, P)["verdict"] == "needs_verification"


def test_not_eligible_gets_no_email():
    wf = start("u2", profile={**P, "cgpa": 6.0})
    a.run(wf, "u2")
    w = a.get(wf, "u2")
    assert w["state"]["route"] == "skip" and w["status"] == "completed" and "email" not in w["state"]


def test_pause_resume_persisted():
    wf = start("u3")
    a.run(wf, "u3", limit=2)
    assert a.get(wf, "u3")["step"] == 2
    a.run(wf, "u3")
    assert a.get(wf, "u3")["status"] == "waiting_approval"


def test_failure_retry_then_recover(monkeypatch):
    wf = start("u4")
    good = a.TOOLS["calendar"]

    def boom(*_):
        raise OSError("disk busy")

    monkeypatch.setitem(a.TOOLS, "calendar", boom)
    a.run(wf, "u4")
    assert a.get(wf, "u4")["status"] == "failed"
    assert len(a.q("SELECT 1 x FROM audit WHERE wf=? AND tool='retry'", wf)) == 3
    monkeypatch.setitem(a.TOOLS, "calendar", good)
    a.run(wf, "u4")
    assert a.get(wf, "u4")["status"] == "waiting_approval"


def test_permissions_and_isolation():
    with pytest.raises(PermissionError):
        a.folder("..", "../..")
    wf = start("u5")
    assert c.get(f"/api/workflows/{wf}", headers={"x-user": "other"}).status_code == 404
    assert c.delete("/api/memory/profile", headers={"x-user": "u5"}).status_code == 409


def test_seven_stage_loop_and_db_records():
    wf = start("u6")
    a.run(wf, "u6")
    w = a.get(wf, "u6")
    stage_names = [s["stage"] for s in w["state"]["stages"]]
    assert stage_names == ["OBSERVE", "UNDERSTAND", "PLAN", "VALIDATE", "EXECUTE", "VERIFY", "REMEMBER"]
    apps = c.get("/api/applications", headers={"x-user": "u6"}).json()
    assert len(apps) >= 1 and apps[0]["company"] == "Nimbus Labs"
    tasks = c.get(f"/api/tasks?wf={wf}", headers={"x-user": "u6"}).json()
    assert len(tasks) >= 4 and all(t["status"] == "done" for t in tasks)


def test_conflict_detection_and_docx():
    d = docx.Document()
    d.add_paragraph("Company: BetaCorp")
    d.add_paragraph("Role: Backend Intern")
    d.add_paragraph("Minimum CGPA: 7.0")
    d.add_paragraph("Minimum CGPA: 8.5")
    buf = io.BytesIO()
    d.save(buf)
    extracted = a.extract(web.read("notice.docx", buf.getvalue()))
    assert extracted["company"]["value"] == "BetaCorp"
    assert "_conflicts" in extracted and len(extracted["_conflicts"]["value"]) == 1


def test_invalid_and_empty_documents():
    res_ext = c.post("/api/documents", files={"file": ("bad.exe", b"mz")}, headers={"x-user": "u7"})
    assert res_ext.status_code == 400
    res_empty = c.post("/api/documents", files={"file": ("empty.txt", b"   \n ")}, headers={"x-user": "u7"})
    assert res_empty.status_code == 400
    res_bad_pdf = c.post("/api/documents", files={"file": ("corrupt.pdf", b"%PDF-not-real")}, headers={"x-user": "u7"})
    assert res_bad_pdf.status_code == 400


def test_safety_checkpoint_and_redaction():
    redacted = SafetyCheckpoint.redact_sensitive("key=AIzaSyDummySecretValue1234567890123")
    assert "[REDACTED_GEMINI_KEY]" in redacted
    with pytest.raises(SafetyError):
        SafetyCheckpoint.validate_tool_permission("send_email", a.TOOLS)
    with pytest.raises(PermissionError):
        SafetyCheckpoint.validate_tool_permission("rm_rf", a.TOOLS)


def test_memory_feedback_learning():
    c.put("/api/profile", json=P, headers={"x-user": "u8"})
    fb = c.post(
        "/api/memory/feedback",
        json={"rating": 5, "category": "email_draft", "comment": "Please keep emails concise and include https://github.com/u8dev"},
        headers={"x-user": "u8"},
    )
    assert fb.status_code == 200
    c.post(
        "/api/memory/feedback",
        json={"rating": 5, "category": "email_draft", "comment": "Include portfolio https://github.com/u8dev"},
        headers={"x-user": "u8"},
    )
    wf = c.post("/api/documents", files={"file": ("n.txt", TEXT)}, headers={"x-user": "u8"}).json()["id"]
    w = a.get(wf, "u8")
    assert "https://github.com/u8dev" in w["state"]["email"]["body"]
    assert any("email draft style" in rec for rec in w["state"]["decision"]["recommendations"])


def test_approval_rejection_and_replay_and_cancel():
    c.put("/api/profile", json=P, headers={"x-user": "u9"})
    wf = c.post("/api/documents", files={"file": ("n.txt", TEXT)}, headers={"x-user": "u9"}).json()["id"]
    rej = c.post(f"/api/approvals/{wf}?approve=false", headers={"x-user": "u9"})
    assert rej.status_code == 200
    assert not (a.folder("u9", wf) / "outbox.eml").exists()
    rep = c.get(f"/api/workflows/{wf}/replay", headers={"x-user": "u9"})
    assert rep.status_code == 200 and len(rep.json()["events"]) >= 5

    wf2 = start("u9", text="Company: Gamma\nRole: QA")
    assert c.post(f"/api/workflows/{wf2}/cancel", headers={"x-user": "u9"}).status_code == 200
    assert a.get(wf2, "u9")["status"] == "cancelled"
    assert c.get("/api/dashboard", headers={"x-user": "u9"}).status_code == 200
