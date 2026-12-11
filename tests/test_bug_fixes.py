import os
import tempfile
from pathlib import Path

os.environ["CF_WORKSPACE"] = tempfile.mkdtemp()
os.environ.pop("GEMINI_API_KEY", None)

from fastapi.testclient import TestClient

import agent as a
import app as web

c = TestClient(web.app)
NIMBUS = open("samples/notice.txt", encoding="utf-8").read().replace("2026", "2099")
NORTHSTAR_PDF = Path(r"C:\Users\Dharshini\Downloads\CampusFlow_AI_Test_Placement_Notice.pdf")

BASE_PROFILE = {
    "name": "Aarav Sharma",
    "degree": "B.Tech",
    "department": "CSE",
    "graduation_year": 2027,
    "cgpa": 8.0,
    "backlogs": 0,
    "skills": ["Python", "SQL", "Git"],
}


def test_bug1_eligibility_cases_and_reevaluate():
    # 1. Eligible
    n = a.extract(NIMBUS)
    assert a.eligibility(n, BASE_PROFILE, NIMBUS)["verdict"] == "eligible"

    # 2. Ineligible (low CGPA & active backlogs)
    assert a.eligibility(n, {**BASE_PROFILE, "cgpa": 6.5}, NIMBUS)["verdict"] == "not_eligible"
    assert a.eligibility(n, {**BASE_PROFILE, "backlogs": 1}, NIMBUS)["verdict"] == "not_eligible"

    # 3. Missing CGPA -> needs_verification, never assumed 0 or ineligible
    dec_cgpa = a.eligibility(n, {**BASE_PROFILE, "cgpa": None}, NIMBUS)
    assert dec_cgpa["verdict"] == "needs_verification" and "cgpa" in dec_cgpa["missing_profile_fields"]

    # 4. Missing backlogs
    dec_bl = a.eligibility(n, {**BASE_PROFILE, "backlogs": None}, NIMBUS)
    assert dec_bl["verdict"] == "needs_verification" and "backlogs" in dec_bl["missing_profile_fields"]

    # 5. Missing department
    dec_dept = a.eligibility(n, {**BASE_PROFILE, "department": ""}, NIMBUS)
    assert dec_dept["verdict"] == "needs_verification" and "department" in dec_dept["missing_profile_fields"]

    # 6. Missing degree
    dec_deg = a.eligibility(n, {**BASE_PROFILE, "degree": ""}, NIMBUS)
    assert dec_deg["verdict"] == "needs_verification" and "degree" in dec_deg["missing_profile_fields"]

    # 7. Missing skills
    dec_sk = a.eligibility(n, {**BASE_PROFILE, "skills": []}, NIMBUS)
    assert "skills" in dec_sk["missing_profile_fields"]

    # 8. Invalid profile values rejected by Pydantic
    assert c.put("/api/profile", json={**BASE_PROFILE, "cgpa": 11.5}, headers={"x-user": "b1_u"}).status_code == 422
    assert c.put("/api/profile", json={**BASE_PROFILE, "backlogs": -1}, headers={"x-user": "b1_u"}).status_code == 422

    # 9. Re-evaluate without re-uploading document
    c.put("/api/profile", json={**BASE_PROFILE, "cgpa": None}, headers={"x-user": "b1_re"})
    wf = c.post("/api/documents", files={"file": ("nimbus.txt", NIMBUS)}, headers={"x-user": "b1_re"}).json()["id"]
    assert a.get(wf, "b1_re")["state"]["decision"]["verdict"] == "needs_verification"
    c.put("/api/profile", json=BASE_PROFILE, headers={"x-user": "b1_re"})
    re_res = c.post(f"/api/workflows/{wf}/reevaluate", headers={"x-user": "b1_re"})
    assert re_res.status_code == 200
    assert re_res.json()["state"]["decision"]["verdict"] == "eligible"


def test_bug2_northstar_pdf_extraction_and_document_isolation():
    if NORTHSTAR_PDF.exists():
        raw_bytes = NORTHSTAR_PDF.read_bytes()
        text = web.read(NORTHSTAR_PDF.name, raw_bytes)
    else:
        text = (
            "Company\nNorthstar Digital Systems (Fictional)\n"
            "Role\nGraduate Software Engineer – Trainee\n"
            "Eligible degree\nB.E. / B.Tech in CSE, IT, AI&DS; or an equivalent computing discipline\n"
            "Graduation year\n2026 or 2027\n"
            "Minimum CGPA\n7.0 / 10.0, with no active backlogs at the time of joining\n"
            "Application deadline\n20 December 2026, 5:00 PM IST\n"
            "Compensation\nIllustrative CTC: ₹4.8 LPA (fictional)\n"
        )
        raw_bytes = text.encode("utf-8")

    ext = a.extract(text)
    assert "Northstar Digital Systems" in ext["company"]["value"]
    assert "Graduate Software Engineer" in ext["role"]["value"]
    assert "B.Tech" in ext["degree"]["value"]
    assert "2026" in ext["graduation_year"]["value"]
    assert ext["min_cgpa"]["value"].startswith("7.0")
    assert "no active backlogs" in ext["max_backlogs"]["value"].lower()
    assert a.parse_date(ext["deadline"]["value"]) == "2026-12-20"
    assert "4.8 LPA" in ext["salary"]["value"]

    # Normalized eligibility against Northstar notice
    dec = a.eligibility(ext, BASE_PROFILE, text)
    assert dec["verdict"] == "eligible"

    # Sequential uploads must not leak extracted data across workflows
    u = "b2_iso"
    c.put("/api/profile", json=BASE_PROFILE, headers={"x-user": u})
    r1 = c.post("/api/documents", files={"file": ("nimbus.txt", NIMBUS)}, headers={"x-user": u}).json()
    r2 = c.post(
        "/api/documents",
        files={"file": ("CampusFlow_AI_Test_Placement_Notice.pdf" if NORTHSTAR_PDF.exists() else "northstar.txt", raw_bytes)},
        headers={"x-user": u},
    ).json()
    w1 = a.get(r1["id"], u)
    w2 = a.get(r2["id"], u)
    assert w1["state"]["doc_id"] != w2["state"]["doc_id"]
    assert w1["state"]["notice"]["company"]["value"] == "Nimbus Labs"
    assert "Northstar Digital Systems" in w2["state"]["notice"]["company"]["value"]


def test_bug3_workflow_stage_state_machine():
    u = "b3_sm"
    c.put("/api/profile", json=BASE_PROFILE, headers={"x-user": u})
    wf = c.post("/api/documents", files={"file": ("n.txt", NIMBUS)}, headers={"x-user": u}).json()["id"]
    w_wait = a.get(wf, u)
    stages_wait = {s["stage"]: s["status"] for s in w_wait["state"]["stages"]}
    assert w_wait["status"] == "waiting_approval"
    assert stages_wait["OBSERVE"] == "done"
    assert stages_wait["ANALYZE"] == "done"
    assert stages_wait["PLAN"] == "done"
    assert stages_wait["VALIDATE"] == "done"
    assert stages_wait["EXECUTE"] == "waiting_approval"
    assert stages_wait["VERIFY"] == "pending"
    assert stages_wait["REMEMBER"] == "pending"

    # Approve -> EXECUTE, VERIFY, REMEMBER all become done
    assert c.post(f"/api/approvals/{wf}?approve=true", headers={"x-user": u}).status_code == 200
    w_done = a.get(wf, u)
    stages_done = {s["stage"]: s["status"] for s in w_done["state"]["stages"]}
    assert w_done["status"] == "completed"
    assert all(stages_done[k] == "done" for k in ("EXECUTE", "VERIFY", "REMEMBER"))

    # Reject -> EXECUTE becomes blocked, VERIFY & REMEMBER complete
    wf2 = c.post("/api/documents", files={"file": ("n2.txt", NIMBUS.replace("Nimbus Labs", "Omega Tech"))}, headers={"x-user": u}).json()["id"]
    assert c.post(f"/api/approvals/{wf2}?approve=false", headers={"x-user": u}).status_code == 200
    w_rej = a.get(wf2, u)
    stages_rej = {s["stage"]: s["status"] for s in w_rej["state"]["stages"]}
    assert w_rej["status"] == "completed"
    assert stages_rej["EXECUTE"] == "blocked"
    assert stages_rej["VERIFY"] == "done"
    assert stages_rej["REMEMBER"] == "done"
