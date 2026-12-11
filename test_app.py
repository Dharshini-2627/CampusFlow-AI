import os, tempfile
os.environ["CF_WORKSPACE"] = tempfile.mkdtemp(); os.environ.pop("GEMINI_API_KEY", None)
import fitz, pytest
from fastapi.testclient import TestClient
import agent as a, app as web

TEXT = open("samples/notice.txt").read().replace("2026", "2099")
P = {"name":"Test Student","degree":"B.Tech","department":"CSE","cgpa":8.0,"backlogs":0,"skills":["Python"]}
c = TestClient(web.app)
def start(user, text=TEXT, profile=P):
    c.put("/api/profile", json=profile, headers={"x-user":user})
    return a.create(user, text)

def test_end_to_end_and_approval():
    c.put("/api/profile", json=P, headers={"x-user":"u1"})
    wf = c.post("/api/documents", files={"file":("n.txt",TEXT)}, headers={"x-user":"u1"}).json()["id"]
    w = a.get(wf,"u1"); d = a.folder("u1",wf)
    assert w["status"] == "waiting_approval" and w["state"]["decision"]["verdict"] == "eligible"
    assert all((d/f).exists() for f in ("checklist.md","deadline.ics","draft.txt")) and not (d/"outbox.eml").exists()
    assert a.q("SELECT 1 x FROM audit WHERE wf=? AND status='rejected'", wf)
    assert not a.decide(wf,"intruder",True)
    assert a.decide(wf,"u1",True) and (d/"outbox.eml").exists() and not a.decide(wf,"u1",True)

def test_pdf_and_unknowns():
    doc = fitz.open(); doc.new_page().insert_text((72,72), "Company: Acme\nRole: Analyst")
    n = a.extract(web.read("x.pdf", doc.tobytes()))
    assert n["company"]["value"] == "Acme" and n["salary"]["value"] == "unknown"
    assert a.eligibility(n, P)["verdict"] == "needs_verification"

def test_not_eligible_gets_no_email():
    wf = start("u2", profile={**P,"cgpa":6.0}); a.run(wf,"u2")
    w = a.get(wf,"u2"); assert w["state"]["route"] == "skip" and w["status"] == "completed" and "email" not in w["state"]

def test_pause_resume_persisted():
    wf = start("u3"); a.run(wf,"u3",limit=2); assert a.get(wf,"u3")["step"] == 2
    a.run(wf,"u3"); assert a.get(wf,"u3")["status"] == "waiting_approval"

def test_failure_retry_then_recover(monkeypatch):
    wf = start("u4"); good = a.TOOLS["calendar"]
    def boom(*_): raise OSError("disk busy")
    monkeypatch.setitem(a.TOOLS,"calendar",boom); a.run(wf,"u4")
    assert a.get(wf,"u4")["status"] == "failed"
    assert len(a.q("SELECT 1 x FROM audit WHERE wf=? AND tool='retry'", wf)) == 3
    monkeypatch.setitem(a.TOOLS,"calendar",good); a.run(wf,"u4")
    assert a.get(wf,"u4")["status"] == "waiting_approval"

def test_permissions_and_isolation():
    with pytest.raises(PermissionError): a.folder("..","../..")
    wf = start("u5"); assert c.get(f"/api/workflows/{wf}", headers={"x-user":"other"}).status_code == 404
    assert c.delete("/api/memory/profile", headers={"x-user":"u5"}).status_code == 409
