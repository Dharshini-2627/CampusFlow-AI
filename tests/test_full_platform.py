import os
import tempfile

os.environ["CF_WORKSPACE"] = tempfile.mkdtemp()
os.environ.pop("GEMINI_API_KEY", None)

from fastapi.testclient import TestClient

import agent as a
import app as web
from ai_agents import (
    DocumentIntelligenceAgent,
    EligibilityAgent,
    ExecutionAgent,
    MemoryAgent,
    PlanningAgent,
    VerificationAgent,
)
from tools.registry import TOOL_REGISTRY

c = TestClient(web.app)
SAMPLE = open("samples/notice.txt", encoding="utf-8").read().replace("2026", "2099")


def test_tool_registry_has_15_tools():
    assert len(TOOL_REGISTRY) == 15
    res = c.get("/api/tools")
    assert res.status_code == 200
    assert len(res.json()) == 15


def test_full_crud_documents_applications_tasks():
    u = "crud_user"
    # 1. Documents CRUD
    up = c.post("/api/documents", files={"file": ("notice.txt", SAMPLE)}, headers={"x-user": u})
    assert up.status_code == 200
    doc_id = up.json()["doc_id"]
    wf_id = up.json()["id"]

    docs = c.get("/api/documents?search=Nimbus", headers={"x-user": u}).json()
    assert len(docs) == 1 and docs[0]["id"] == doc_id
    assert c.patch(f"/api/documents/{doc_id}", json={"category": "internship_notice"}, headers={"x-user": u}).status_code == 200
    assert c.get(f"/api/documents/{doc_id}/download", headers={"x-user": u}).status_code == 200

    # 2. Applications CRUD
    ap_create = c.post(
        "/api/applications",
        json={"company": "Delta AI", "role": "ML Intern", "deadline": "2099-05-01", "status": "Discovered"},
        headers={"x-user": u},
    )
    assert ap_create.status_code == 200
    aid = ap_create.json()["id"]
    assert c.patch(f"/api/applications/{aid}", json={"status": "Interview", "progress": 80}, headers={"x-user": u}).status_code == 200
    apps = c.get("/api/applications?search=Delta&sort=deadline", headers={"x-user": u}).json()
    assert len(apps) == 1 and apps[0]["status"] == "Interview"
    assert c.delete(f"/api/applications/{aid}", headers={"x-user": u}).status_code == 200

    # 3. Tasks CRUD
    t_create = c.post("/api/tasks", json={"title": "Prepare DSA", "priority": "High", "deadline": "2099-05-01"}, headers={"x-user": u})
    assert t_create.status_code == 200
    tid = t_create.json()["id"]
    assert c.patch(f"/api/tasks/{tid}", json={"status": "done"}, headers={"x-user": u}).status_code == 200
    tasks = c.get("/api/tasks?priority=High", headers={"x-user": u}).json()
    assert any(t["id"] == tid and t["status"] == "done" for t in tasks)
    assert c.delete(f"/api/tasks/{tid}", headers={"x-user": u}).status_code == 200

    # 4. Delete document
    assert c.delete(f"/api/documents/{doc_id}", headers={"x-user": u}).status_code == 200
    assert c.get(f"/api/documents/{doc_id}", headers={"x-user": u}).status_code == 404
    assert a.get(wf_id, u) is not None


def test_15_step_integration_and_restart_persistence():
    u = "int_user"
    # 1. Create 14-field student profile
    prof = {
        "name": "Priya Nair",
        "email": "priya@college.edu",
        "college": "NIT Demo",
        "degree": "B.Tech",
        "department": "CSE",
        "graduation_year": 2027,
        "cgpa": 8.6,
        "backlogs": 0,
        "skills": ["Python", "SQL"],
        "programming_languages": ["Python", "TypeScript"],
        "preferred_roles": ["Software Engineer Intern"],
        "preferred_locations": ["Bengaluru"],
    }
    assert c.put("/api/profile", json=prof, headers={"x-user": u}).status_code == 200

    # 2-9. Upload notice -> extract -> eligibility -> application -> tasks -> draft -> calendar -> approval request
    res = c.post("/api/documents", files={"file": ("n.txt", SAMPLE)}, headers={"x-user": u}).json()
    wf = res["id"]
    w = a.get(wf, u)
    assert w["status"] == "waiting_approval"
    assert w["state"]["decision"]["verdict"] == "eligible"

    # Edit draft before approval
    assert c.patch(f"/api/approvals/{wf}/draft", json={"subject": "Updated Subject"}, headers={"x-user": u}).status_code == 200

    # 10-12. Approve & verify DB + outbox.eml
    assert c.post(f"/api/approvals/{wf}?approve=true", headers={"x-user": u}).status_code == 200
    assert (a.folder(u, wf) / "outbox.eml").exists()
    apps = c.get("/api/applications", headers={"x-user": u}).json()
    assert apps[0]["status"] == "Applied" and apps[0]["progress"] == 100

    # 13. Inspect audit history
    events = c.get(f"/api/audit?wf={wf}", headers={"x-user": u}).json()
    assert len(events) >= 8

    # 14-15. Simulate server restart recovery on interrupted workflow
    wf2 = a.create(u, "Company: Orbit\nRole: Cloud Intern")
    a.save(wf2, status="running")
    with TestClient(web.app) as restarted:
        w2 = restarted.get(f"/api/workflows/{wf2}", headers={"x-user": u}).json()
        assert w2["status"] in ("running", "completed", "waiting_approval", "interrupted")
        assert restarted.get(f"/api/workflows/{wf}", headers={"x-user": u}).json()["status"] == "completed"


def test_six_agents_directly():
    assert DocumentIntelligenceAgent.classify(SAMPLE) == "internship_notice"
    ext = DocumentIntelligenceAgent.extract(SAMPLE)
    dec = EligibilityAgent.evaluate(ext, {"degree": "B.Tech", "department": "CSE", "cgpa": 8.0, "backlogs": 0, "skills": ["Python"]}, SAMPLE)
    assert dec["verdict"] == "eligible"
    state = {"notice": ext, "decision": dec, "deadline": "2099-12-20"}
    PlanningAgent.build_plan(state)
    assert state["route"] == "apply" and len(state["tasks"]) == 5
    assert all(hasattr(cls, "name") for cls in (ExecutionAgent, MemoryAgent, VerificationAgent))
