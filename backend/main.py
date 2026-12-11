import json
import logging
import re
import threading
import uuid
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import agent as a
from document_processing import (
    MAX_FILE_BYTES,
    compute_sha256,
    extract_text_from_bytes,
    save_document_file,
)
from safety import SafetyCheckpoint
from tools import get_user_feedback, get_user_memories, upsert_memory, val
from tools.registry import list_tool_specs

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("campusflow.api")

ROOT_DIR = Path(__file__).resolve().parent.parent


@asynccontextmanager
async def life(app: FastAPI):
    a.q("UPDATE workflows SET status='interrupted' WHERE status IN ('running','queued')")
    for w in a.q("SELECT id,user FROM workflows WHERE status='interrupted'"):
        threading.Thread(target=a.run, args=(w["id"], w["user"]), daemon=True).start()
    yield


app = FastAPI(title="CampusFlow AI", version="2.1.0", lifespan=life)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

frontend_dist = ROOT_DIR / "frontend" / "dist"
static_dir = ROOT_DIR / "static"
if (frontend_dist / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(frontend_dist / "assets")), name="assets")
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")


def who(x_user: str = Header("demo")) -> str:
    try:
        return SafetyCheckpoint.validate_user(x_user)
    except PermissionError:
        raise HTTPException(400, "Bad user id")


class Profile(BaseModel):
    name: str = ""
    email: str = ""
    college: str = ""
    degree: str = ""
    department: str = ""
    graduation_year: int | None = Field(None, ge=1990, le=2050)
    cgpa: float | None = Field(None, ge=0, le=10)
    backlogs: int | None = Field(None, ge=0)
    skills: list[str] = []
    technical_skills: list[str] = []
    programming_languages: list[str] = []
    certifications: list[str] = []
    projects: list[str] = []
    preferred_roles: list[str] = []
    preferred_locations: list[str] = []


class DocumentPatch(BaseModel):
    filename: str | None = None
    category: str | None = None


class ApplicationIn(BaseModel):
    company: str = Field(..., min_length=1, max_length=255)
    role: str = Field(..., min_length=1, max_length=255)
    eligibility: str = "Eligibility Pending"
    deadline: str = "unknown"
    salary: str = "unknown"
    skills: str = ""
    priority: str = "Medium"
    status: str = "Discovered"
    progress: int = Field(0, ge=0, le=100)
    notes: str = ""
    apply_link: str = ""
    contact_email: str = ""


class ApplicationPatch(BaseModel):
    company: str | None = None
    role: str | None = None
    eligibility: str | None = None
    deadline: str | None = None
    salary: str | None = None
    skills: str | None = None
    priority: str | None = None
    status: str | None = None
    progress: int | None = Field(None, ge=0, le=100)
    notes: str | None = None


class TaskIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    description: str = ""
    priority: str = Field("Medium", pattern="^(Critical|High|Medium|Low)$")
    deadline: str = ""
    wf: str | None = None


class TaskPatch(BaseModel):
    title: str | None = None
    description: str | None = None
    priority: str | None = Field(None, pattern="^(Critical|High|Medium|Low)$")
    deadline: str | None = None
    status: str | None = Field(None, pattern="^(pending|in_progress|done)$")


class DraftPatch(BaseModel):
    to: str | None = None
    subject: str | None = None
    body: str | None = None


class MemoryItemIn(BaseModel):
    kind: str = Field(..., pattern="^(preference|learned_rule|note|application_history)$")
    key: str = Field(..., min_length=1, max_length=128)
    value: str = Field(..., min_length=1, max_length=2000)


class FeedbackIn(BaseModel):
    wf: str = "-"
    rating: int = Field(5, ge=1, le=5)
    category: str = Field("helpful", min_length=1, max_length=64)
    comment: str = Field(..., min_length=2, max_length=2000)
    learned_rule: str | None = None


def read(name: str, data: bytes) -> str:
    text, _ = extract_text_from_bytes(name, data)
    return text


@app.get("/")
def home():
    if (frontend_dist / "index.html").exists():
        return FileResponse(str(frontend_dist / "index.html"))
    return FileResponse(str(static_dir / "index.html"))


@app.get("/api/tools")
def get_tools():
    return list_tool_specs()


# ---------------- PROFILE & MEMORY ----------------
@app.get("/api/profile")
def get_profile(u: str = Depends(who)):
    r = a.q("SELECT data FROM profiles WHERE user=?", u)
    return json.loads(r[0]["data"]) if r else Profile().model_dump()


@app.put("/api/profile")
def put_profile(p: Profile, u: str = Depends(who)):
    a.q("INSERT OR REPLACE INTO profiles VALUES(?,?)", u, p.model_dump_json())
    a.log(u, "-", "memory", "update_profile", "ok", {"name": p.name, "degree": p.degree})
    return p


@app.get("/api/memory")
def memory(u: str = Depends(who)):
    r = a.q("SELECT data FROM profiles WHERE user=?", u)
    return {
        "profile": json.loads(r[0]["data"]) if r else None,
        "history": a.q("SELECT id,status,created FROM workflows WHERE user=? ORDER BY created DESC", u),
        "memories": get_user_memories(u),
        "feedback": get_user_feedback(u),
    }


@app.delete("/api/memory/profile")
def forget(confirm: bool = False, u: str = Depends(who)):
    if not confirm:
        raise HTTPException(409, "Pass confirm=true")
    a.q("DELETE FROM profiles WHERE user=?", u)
    a.log(u, "-", "memory", "delete_profile", "ok")
    return {"deleted": True}


@app.get("/api/memory/items")
def list_memory_items(u: str = Depends(who)):
    return get_user_memories(u)


@app.post("/api/memory/items")
def save_memory_item(item: MemoryItemIn, u: str = Depends(who)):
    mid = upsert_memory(u, item.kind, item.key, item.value)
    a.log(u, "-", "memory", "upsert_memory", "ok", {"key": item.key, "kind": item.kind})
    return {"id": mid, "ok": True}


@app.delete("/api/memory/items/{mid}")
def delete_memory_item(mid: str, u: str = Depends(who)):
    changed = a.q("DELETE FROM memories WHERE id=? AND user=?", mid, u)
    if not changed:
        raise HTTPException(404, "Memory item not found")
    a.log(u, "-", "memory", "delete_memory", "ok", {"id": mid})
    return {"deleted": True}


@app.get("/api/memory/feedback")
def list_feedback(u: str = Depends(who)):
    return get_user_feedback(u)


@app.post("/api/memory/feedback")
def submit_feedback(fb: FeedbackIn, u: str = Depends(who)):
    fid = uuid.uuid4().hex[:10]
    learned = fb.learned_rule
    low = fb.comment.lower()
    if not learned:
        if "concise" in low or "short" in low:
            upsert_memory(u, "learned_rule", "email_style", "concise", fb.wf)
            learned = "email_style=concise"
        elif "detailed" in low or "long" in low:
            upsert_memory(u, "learned_rule", "email_style", "detailed", fb.wf)
            learned = "email_style=detailed"
        elif "github" in low or "portfolio" in low:
            url_m = re.search(r"https?://\S+", fb.comment)
            if url_m:
                upsert_memory(u, "learned_rule", "portfolio_url", url_m.group(0), fb.wf)
                learned = f"portfolio_url={url_m.group(0)}"
        else:
            upsert_memory(u, "learned_rule", f"feedback_{fid}", fb.comment[:200], fb.wf)
            learned = f"note={fb.comment[:80]}"

    a.q(
        "INSERT INTO feedback(id,user,wf,rating,category,comment,learned_rule,created) VALUES(?,?,?,?,?,?,?,?)",
        fid, u, fb.wf, fb.rating, fb.category, fb.comment, learned or "", a.now(),
    )
    a.log(u, fb.wf, "memory", "feedback", "ok", {"rating": fb.rating, "learned_rule": learned})
    return {"id": fid, "learned_rule": learned, "ok": True}


# ---------------- DOCUMENTS ----------------
def _ingest_document(u: str, filename: str, data: bytes, bg: BackgroundTasks) -> dict:
    if len(data) > MAX_FILE_BYTES:
        raise HTTPException(413, "Limit is 5 MB")
    try:
        text, ext = extract_text_from_bytes(filename, data)
    except Exception as e:
        a.log(u, "-", "document", "upload", "failed", f"Cannot read {filename}: {e}")
        raise HTTPException(400, f"Cannot read file: {e}")
    if not text.strip():
        a.log(u, "-", "document", "upload", "failed", f"Empty text in {filename}")
        raise HTTPException(400, "No text found (scanned PDFs are unsupported)")

    digest = compute_sha256(data)
    dup = a.q("SELECT id, wf_id FROM documents WHERE user=? AND sha256=?", u, digest)
    doc_id = uuid.uuid4().hex[:10]
    stored = save_document_file(u, doc_id, filename, data)
    wf = a.create(u, text, filename, doc_id=doc_id)
    ts = a.now()
    a.q(
        """INSERT INTO documents
           (id,user,filename,file_type,file_size,sha256,category,status,stored_path,extracted_text,extracted_json,ai_analysis,error_detail,wf_id,created,updated)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        doc_id, u, filename, ext, len(data), digest, "placement_notice", "queued", str(stored), text, "{}", "{}", "", wf, ts, ts,
    )
    bg.add_task(a.run, wf, u)
    return {"id": wf, "doc_id": doc_id, "duplicate_of": dup[0]["id"] if dup else None}


@app.post("/api/documents")
async def upload(file: UploadFile, bg: BackgroundTasks, u: str = Depends(who)):
    data = await file.read(MAX_FILE_BYTES + 1)
    return _ingest_document(u, file.filename or "", data, bg)


@app.post("/api/documents/batch")
async def upload_batch(files: list[UploadFile], bg: BackgroundTasks, u: str = Depends(who)):
    results = []
    for f in files:
        data = await f.read(MAX_FILE_BYTES + 1)
        results.append(_ingest_document(u, f.filename or "", data, bg))
    return {"uploaded": results}


@app.get("/api/documents")
def list_documents(search: str = "", category: str = "", status: str = "", u: str = Depends(who)):
    rows = a.q("SELECT * FROM documents WHERE user=? ORDER BY created DESC", u)
    out = []
    for r in rows:
        if search and search.lower() not in (r["filename"] + " " + r["extracted_text"]).lower():
            continue
        if category and r["category"] != category:
            continue
        if status and r["status"] != status:
            continue
        out.append({
            **r,
            "extracted_json": json.loads(r["extracted_json"] or "{}"),
            "ai_analysis": json.loads(r["ai_analysis"] or "{}"),
        })
    return out


@app.get("/api/documents/{doc_id}")
def get_document(doc_id: str, u: str = Depends(who)):
    rows = a.q("SELECT * FROM documents WHERE id=? AND user=?", doc_id, u)
    if not rows:
        raise HTTPException(404, "Document not found")
    r = rows[0]
    return {
        **r,
        "extracted_json": json.loads(r["extracted_json"] or "{}"),
        "ai_analysis": json.loads(r["ai_analysis"] or "{}"),
    }


@app.patch("/api/documents/{doc_id}")
def patch_document(doc_id: str, body: DocumentPatch, u: str = Depends(who)):
    rows = a.q("SELECT * FROM documents WHERE id=? AND user=?", doc_id, u)
    if not rows:
        raise HTTPException(404, "Document not found")
    fn = body.filename if body.filename is not None else rows[0]["filename"]
    cat = body.category if body.category is not None else rows[0]["category"]
    a.q("UPDATE documents SET filename=?, category=?, updated=? WHERE id=? AND user=?", fn, cat, a.now(), doc_id, u)
    return {"ok": True}


@app.delete("/api/documents/{doc_id}")
def delete_document(doc_id: str, u: str = Depends(who)):
    rows = a.q("SELECT stored_path FROM documents WHERE id=? AND user=?", doc_id, u)
    if not rows:
        raise HTTPException(404, "Document not found")
    p = Path(rows[0]["stored_path"]) if rows[0]["stored_path"] else None
    if p and p.exists():
        p.unlink(missing_ok=True)
    a.q("DELETE FROM documents WHERE id=? AND user=?", doc_id, u)
    a.log(u, "-", "document", "delete_document", "ok", {"doc_id": doc_id})
    return {"deleted": True}


@app.post("/api/documents/{doc_id}/reprocess")
def reprocess_document(doc_id: str, bg: BackgroundTasks, u: str = Depends(who)):
    rows = a.q("SELECT * FROM documents WHERE id=? AND user=?", doc_id, u)
    if not rows:
        raise HTTPException(404, "Document not found")
    r = rows[0]
    wf = a.create(u, r["extracted_text"], r["filename"], doc_id=doc_id)
    a.q("UPDATE documents SET wf_id=?, status='queued', updated=? WHERE id=? AND user=?", wf, a.now(), doc_id, u)
    bg.add_task(a.run, wf, u)
    return {"id": wf, "doc_id": doc_id}


@app.get("/api/documents/{doc_id}/download")
def download_document(doc_id: str, u: str = Depends(who)):
    rows = a.q("SELECT filename, stored_path FROM documents WHERE id=? AND user=?", doc_id, u)
    if not rows or not rows[0]["stored_path"]:
        raise HTTPException(404, "Document file not found")
    p = Path(rows[0]["stored_path"])
    if not p.exists():
        raise HTTPException(404, "File missing on disk")
    return FileResponse(str(p), filename=rows[0]["filename"])


@app.post("/api/samples/{sample_name}")
def run_sample(sample_name: str, bg: BackgroundTasks, u: str = Depends(who)):
    if sample_name not in ("notice.txt", "notice.pdf"):
        raise HTTPException(404, "Sample not found")
    sample_path = ROOT_DIR / "samples" / sample_name
    if not sample_path.exists():
        sample_path = ROOT_DIR / "sample_data" / sample_name
    if not sample_path.exists():
        raise HTTPException(404, "Sample file missing")
    return _ingest_document(u, sample_name, sample_path.read_bytes(), bg)


# ---------------- WORKFLOWS ----------------
def need(wf: str, u: str):
    w = a.get(wf, u)
    if not w:
        raise HTTPException(404, "Not found")
    return w


@app.get("/api/workflows")
def list_workflows(status: str | None = None, u: str = Depends(who)):
    rows = a.q(
        "SELECT * FROM workflows WHERE user=? AND (? IS NULL OR status=?) ORDER BY created DESC",
        u, status, status,
    )
    out = []
    for r in rows:
        st = json.loads(r["state"])
        n = st.get("notice") or {}
        out.append({
            "id": r["id"],
            "status": r["status"],
            "step": r["step"],
            "pause": r["pause"],
            "created": r["created"],
            "filename": st.get("filename", "notice"),
            "company": val(n, "company") if n else "pending",
            "role": val(n, "role") if n else "pending",
            "verdict": (st.get("decision") or {}).get("verdict", "pending"),
            "route": st.get("route", "pending"),
            "priority": st.get("priority", "Medium"),
            "deadline": st.get("deadline"),
            "stages": st.get("stages", []),
            "tasks": st.get("tasks", []),
        })
    return out


@app.get("/api/workflows/{wf}")
def workflow(wf: str, u: str = Depends(who)):
    return need(wf, u)


@app.get("/api/workflows/{wf}/replay")
def workflow_replay(wf: str, u: str = Depends(who)):
    w = need(wf, u)
    events = a.q("SELECT * FROM audit WHERE user=? AND wf=? ORDER BY id", u, wf)
    return {"workflow": w, "events": events}


@app.post("/api/workflows/{wf}/reevaluate")
def reevaluate_workflow(wf: str, u: str = Depends(who)):
    need(wf, u)
    updated = a.reevaluate(wf, u)
    if not updated:
        raise HTTPException(409, "Workflow cannot be re-evaluated before extraction completes")
    return updated


@app.post("/api/workflows/{wf}/{action}")
def control(wf: str, action: str, bg: BackgroundTasks, u: str = Depends(who)):
    w = need(wf, u)
    if action not in ("pause", "resume", "retry", "cancel"):
        raise HTTPException(404, "Unknown action")
    if action == "pause":
        a.save(wf, pause=1)
    elif action == "resume":
        a.save(wf, pause=0)
        bg.add_task(a.run, wf, u)
    elif action == "retry":
        if w["status"] not in ("failed", "paused", "interrupted"):
            raise HTTPException(409, "Only failed, paused, or interrupted workflows can be retried")
        a.save(wf, pause=0)
        bg.add_task(a.run, wf, u)
    elif action == "cancel":
        if not a.cancel(wf, u):
            raise HTTPException(409, "Workflow cannot be cancelled in its current state")
    return {"ok": True}


# ---------------- APPROVALS ----------------
@app.get("/api/approvals")
def approvals(u: str = Depends(who)):
    return a.q("SELECT * FROM approvals WHERE user=? AND status='pending' ORDER BY created DESC", u)


@app.get("/api/approvals/history")
def approvals_history(u: str = Depends(who)):
    return a.q("SELECT * FROM approvals WHERE user=? ORDER BY created DESC", u)


@app.patch("/api/approvals/{aid}/draft")
def edit_approval_draft(aid: str, body: DraftPatch, u: str = Depends(who)):
    rows = a.q("SELECT * FROM approvals WHERE id=? AND user=? AND status='pending'", aid, u)
    if not rows:
        raise HTTPException(404, "Pending approval not found")
    payload = json.loads(rows[0]["payload"])
    if body.to is not None:
        payload["to"] = body.to
    if body.subject is not None:
        payload["subject"] = body.subject
    if body.body is not None:
        payload["body"] = body.body
    a.q("UPDATE approvals SET payload=? WHERE id=? AND user=?", json.dumps(payload), aid, u)
    a.log(u, rows[0]["wf"], "checkpoint", "edit_draft", "ok", {"to": payload.get("to")})
    return {"ok": True, "payload": payload}


@app.post("/api/approvals/{aid}")
def approve(aid: str, approve: bool, u: str = Depends(who)):
    if not a.decide(aid, u, approve):
        raise HTTPException(409, "Not pending")
    return {"ok": True}


# ---------------- APPLICATIONS CRUD ----------------
@app.get("/api/applications")
def list_applications(search: str = "", status: str = "", eligibility: str = "", sort: str = "updated", u: str = Depends(who)):
    rows = a.q("SELECT * FROM applications WHERE user=?", u)
    out = []
    for r in rows:
        if search and search.lower() not in (r["company"] + " " + r["role"]).lower():
            continue
        if status and r["status"] != status:
            continue
        if eligibility and r["eligibility"] != eligibility:
            continue
        out.append(r)
    if sort == "deadline":
        out.sort(key=lambda x: x.get("deadline") or "9999-99-99")
    else:
        out.sort(key=lambda x: x.get("updated") or "", reverse=True)
    return out


@app.post("/api/applications")
def create_application(body: ApplicationIn, u: str = Depends(who)):
    aid = uuid.uuid4().hex[:10]
    a.q(
        """INSERT INTO applications
           (id,user,wf,company,role,eligibility,deadline,salary,skills,priority,status,progress,notes,apply_link,contact_email,updated)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        aid, u, None, body.company, body.role, body.eligibility, body.deadline, body.salary,
        body.skills, body.priority, body.status, body.progress, body.notes, body.apply_link, body.contact_email, a.now(),
    )
    a.log(u, "-", "tracker", "create_application", "ok", {"company": body.company, "role": body.role})
    return {"id": aid, "ok": True}


@app.patch("/api/applications/{aid}")
def patch_application(aid: str, body: ApplicationPatch, u: str = Depends(who)):
    existing = a.q("SELECT * FROM applications WHERE id=? AND user=?", aid, u)
    if not existing:
        raise HTTPException(404, "Application not found")
    cur = existing[0]
    a.q(
        """UPDATE applications SET company=?, role=?, eligibility=?, deadline=?, salary=?, skills=?,
           priority=?, status=?, progress=?, notes=?, updated=? WHERE id=? AND user=?""",
        body.company if body.company is not None else cur["company"],
        body.role if body.role is not None else cur["role"],
        body.eligibility if body.eligibility is not None else cur["eligibility"],
        body.deadline if body.deadline is not None else cur["deadline"],
        body.salary if body.salary is not None else cur["salary"],
        body.skills if body.skills is not None else cur["skills"],
        body.priority if body.priority is not None else cur["priority"],
        body.status if body.status is not None else cur["status"],
        body.progress if body.progress is not None else cur["progress"],
        body.notes if body.notes is not None else cur.get("notes", ""),
        a.now(), aid, u,
    )
    a.log(u, cur["wf"] or "-", "tracker", "update_application", "ok", {"id": aid})
    return {"ok": True}


@app.delete("/api/applications/{aid}")
def delete_application(aid: str, u: str = Depends(who)):
    changed = a.q("DELETE FROM applications WHERE id=? AND user=?", aid, u)
    if not changed:
        raise HTTPException(404, "Application not found")
    a.log(u, "-", "tracker", "delete_application", "ok", {"id": aid})
    return {"deleted": True}


# ---------------- TASKS CRUD ----------------
@app.get("/api/tasks")
def list_tasks(wf: str | None = None, status: str = "", priority: str = "", search: str = "", u: str = Depends(who)):
    rows = a.q("SELECT * FROM tasks WHERE user=? AND (? IS NULL OR wf=?) ORDER BY updated DESC", u, wf, wf)
    out = []
    for r in rows:
        if status and r["status"] != status:
            continue
        if priority and r["priority"] != priority:
            continue
        if search and search.lower() not in (r["title"] + " " + r.get("description", "")).lower():
            continue
        out.append(r)
    return out


@app.post("/api/tasks")
def create_task(body: TaskIn, u: str = Depends(who)):
    tid = uuid.uuid4().hex[:10]
    ts = a.now()
    a.q(
        """INSERT INTO tasks(id,user,wf,title,description,tool,priority,deadline,status,result,created,updated)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
        tid, u, body.wf, body.title, body.description, "manual", body.priority, body.deadline, "pending", "", ts, ts,
    )
    a.log(u, body.wf or "-", "task_manager", "create_task", "ok", {"title": body.title})
    return {"id": tid, "ok": True}


@app.patch("/api/tasks/{tid}")
def patch_task(tid: str, body: TaskPatch, u: str = Depends(who)):
    rows = a.q("SELECT * FROM tasks WHERE id=? AND user=?", tid, u)
    if not rows:
        raise HTTPException(404, "Task not found")
    cur = rows[0]
    a.q(
        "UPDATE tasks SET title=?, description=?, priority=?, deadline=?, status=?, updated=? WHERE id=? AND user=?",
        body.title if body.title is not None else cur["title"],
        body.description if body.description is not None else cur.get("description", ""),
        body.priority if body.priority is not None else cur.get("priority", "Medium"),
        body.deadline if body.deadline is not None else cur.get("deadline", ""),
        body.status if body.status is not None else cur["status"],
        a.now(), tid, u,
    )
    a.log(u, cur["wf"] or "-", "task_manager", "update_task", "ok", {"id": tid})
    return {"ok": True}


@app.delete("/api/tasks/{tid}")
def delete_task(tid: str, u: str = Depends(who)):
    changed = a.q("DELETE FROM tasks WHERE id=? AND user=?", tid, u)
    if not changed:
        raise HTTPException(404, "Task not found")
    a.log(u, "-", "task_manager", "delete_task", "ok", {"id": tid})
    return {"deleted": True}


# ---------------- AUDIT, ANALYTICS & DASHBOARD ----------------
@app.get("/api/audit")
def audit(wf: str | None = None, status: str | None = None, search: str = "", u: str = Depends(who)):
    rows = a.q(
        "SELECT * FROM audit WHERE user=? AND (? IS NULL OR wf=?) AND (? IS NULL OR status=?) ORDER BY id DESC",
        u, wf, wf, status, status,
    )
    if search:
        low = search.lower()
        rows = [r for r in rows if low in (r["agent"] + " " + r["tool"] + " " + r["detail"]).lower()]
    return rows


@app.get("/api/analytics")
def analytics(u: str = Depends(who)):
    s = {r["status"]: r["n"] for r in a.q("SELECT status,COUNT(*) n FROM workflows WHERE user=? GROUP BY status", u)}
    total = sum(s.values())
    completed_or_waiting = s.get("completed", 0) + s.get("waiting_approval", 0)
    actions = a.q("SELECT COUNT(*) n FROM audit WHERE user=? AND agent='executor' AND status='ok'", u)[0]["n"]
    blocked = a.q("SELECT COUNT(*) n FROM audit WHERE user=? AND status='rejected'", u)[0]["n"]
    tasks_total = a.q("SELECT COUNT(*) n FROM tasks WHERE user=?", u)[0]["n"]
    tasks_done = a.q("SELECT COUNT(*) n FROM tasks WHERE user=? AND status='done'", u)[0]["n"]
    pending_ap = a.q("SELECT COUNT(*) n FROM approvals WHERE user=? AND status='pending'", u)[0]["n"]
    docs_total = a.q("SELECT COUNT(*) n FROM documents WHERE user=?", u)[0]["n"]
    docs_ok = a.q("SELECT COUNT(*) n FROM documents WHERE user=? AND status='processed'", u)[0]["n"]
    apps_total = a.q("SELECT COUNT(*) n FROM applications WHERE user=?", u)[0]["n"]
    today_iso = date.today().isoformat()
    overdue_tasks = a.q(
        "SELECT COUNT(*) n FROM tasks WHERE user=? AND status!='done' AND deadline!='' AND deadline<?",
        u, today_iso,
    )[0]["n"]
    success_rate = round((completed_or_waiting / total) * 100, 1) if total else 0.0
    return {
        "notices": total,
        "total_documents": docs_total,
        "processed_documents": docs_ok,
        "total_applications": apps_total,
        "by_status": s,
        "tool_actions": actions,
        "tasks_total": tasks_total,
        "tasks_completed": tasks_done,
        "pending_tasks": max(tasks_total - tasks_done, 0),
        "overdue_tasks": overdue_tasks,
        "pending_approvals": pending_ap,
        "blocked_injections": blocked,
        "success_rate": success_rate,
        "estimated_minutes_saved": actions * 3,
        "manual_minutes_baseline": actions * 4 + total * 5,
        "agent_minutes_actual": round(total * 0.2, 1),
        "assumption": "3 manual minutes per tool action (estimate, not measured)",
    }


@app.get("/api/dashboard")
def dashboard(u: str = Depends(who)):
    stats = analytics(u)
    apps = list_applications(u=u)
    today_iso = date.today().isoformat()
    upcoming = [ap for ap in apps if ap.get("deadline") and ap["deadline"] != "unknown" and ap["deadline"] >= today_iso]
    upcoming.sort(key=lambda x: x["deadline"])
    recent = a.q("SELECT * FROM audit WHERE user=? ORDER BY id DESC LIMIT 12", u)
    recent_docs = a.q("SELECT id,filename,file_type,category,status,wf_id,created FROM documents WHERE user=? ORDER BY created DESC LIMIT 6", u)
    app_by_status: dict[str, int] = {}
    for ap in apps:
        app_by_status[ap["status"]] = app_by_status.get(ap["status"], 0) + 1
    return {
        "stats": stats,
        "upcoming_deadlines": upcoming[:5],
        "recent_activity": recent,
        "recent_documents": recent_docs,
        "app_by_status": app_by_status,
        "active_workflows": stats["by_status"].get("running", 0) + stats["by_status"].get("queued", 0) + stats["by_status"].get("paused", 0),
    }


@app.get("/api/files/{wf}/{name}")
def files(wf: str, name: str, u: str = Depends(who)):
    need(wf, u)
    if name not in ("checklist.md", "deadline.ics", "draft.txt", "outbox.eml", "applications.csv", "report.md"):
        raise HTTPException(404)
    path = a.folder(u, wf)
    path = (path.parent if name.endswith(".csv") else path) / name
    if not path.exists():
        raise HTTPException(404)
    return FileResponse(path, filename=name)
