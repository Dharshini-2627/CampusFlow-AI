import io
import json
import logging
import re
import threading
import uuid
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path

import docx
import fitz
from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import agent as a
from safety import SafetyCheckpoint
from tools import get_user_feedback, get_user_memories, upsert_memory, val

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("campusflow.api")


@asynccontextmanager
async def life(app: FastAPI):
    a.q("UPDATE workflows SET status='interrupted' WHERE status IN ('running','queued')")
    for w in a.q("SELECT id,user FROM workflows WHERE status='interrupted'"):
        threading.Thread(target=a.run, args=(w["id"], w["user"]), daemon=True).start()
    yield


app = FastAPI(title="CampusFlow AI", version="2.0.0", lifespan=life)

static_dir = Path(__file__).parent / "static"
if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")


def who(x_user: str = Header("demo")) -> str:
    # Local demo identity, NOT authentication.
    try:
        return SafetyCheckpoint.validate_user(x_user)
    except PermissionError:
        raise HTTPException(400, "Bad user id")


class Profile(BaseModel):
    name: str = ""
    degree: str = ""
    department: str = ""
    cgpa: float | None = Field(None, ge=0, le=10)
    backlogs: int | None = Field(None, ge=0)
    skills: list[str] = []


class MemoryItemIn(BaseModel):
    kind: str = Field(..., pattern="^(preference|learned_rule|note|application_history)$")
    key: str = Field(..., min_length=1, max_length=80)
    value: str = Field(..., min_length=1, max_length=1000)


class FeedbackIn(BaseModel):
    wf: str = "-"
    rating: int = Field(5, ge=1, le=5)
    category: str = Field("general", min_length=1, max_length=40)
    comment: str = Field(..., min_length=2, max_length=1000)
    learned_rule: str | None = None


class ApplicationPatch(BaseModel):
    status: str | None = None
    progress: int | None = Field(None, ge=0, le=100)


def read(name: str, data: bytes) -> str:
    if not name or "." not in name:
        raise ValueError("Missing file extension. Use PDF, DOCX or TXT")
    ext = name.lower().rsplit(".", 1)[-1]
    if ext == "pdf":
        with fitz.open(stream=data, filetype="pdf") as d:
            return "\n".join(p.get_text() for p in d)
    if ext == "docx":
        return "\n".join(p.text for p in docx.Document(io.BytesIO(data)).paragraphs)
    if ext == "txt":
        return data.decode("utf-8", "replace")
    raise ValueError("Use PDF, DOCX or TXT")


@app.get("/")
def home():
    return FileResponse("static/index.html")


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
        fid,
        u,
        fb.wf,
        fb.rating,
        fb.category,
        fb.comment,
        learned or "",
        a.now(),
    )
    a.log(u, fb.wf, "memory", "feedback", "ok", {"rating": fb.rating, "learned_rule": learned})
    return {"id": fid, "learned_rule": learned, "ok": True}


@app.post("/api/documents")
async def upload(file: UploadFile, bg: BackgroundTasks, u: str = Depends(who)):
    data = await file.read(5_000_001)
    if len(data) > 5_000_000:
        raise HTTPException(413, "Limit is 5 MB")
    try:
        text = read(file.filename or "", data)
    except Exception as e:
        a.log(u, "-", "document", "upload", "failed", f"Cannot read {file.filename}: {e}")
        raise HTTPException(400, f"Cannot read file: {e}")
    if not text.strip():
        a.log(u, "-", "document", "upload", "failed", f"Empty text in {file.filename}")
        raise HTTPException(400, "No text found (scanned PDFs are unsupported)")
    wf = a.create(u, text, file.filename or "notice")
    bg.add_task(a.run, wf, u)
    return {"id": wf}


@app.post("/api/samples/{sample_name}")
def run_sample(sample_name: str, bg: BackgroundTasks, u: str = Depends(who)):
    if sample_name not in ("notice.txt", "notice.pdf"):
        raise HTTPException(404, "Sample not found")
    sample_path = Path(__file__).parent / "samples" / sample_name
    if not sample_path.exists():
        raise HTTPException(404, "Sample file missing")
    text = read(sample_name, sample_path.read_bytes())
    wf = a.create(u, text, sample_name)
    bg.add_task(a.run, wf, u)
    return {"id": wf}


def need(wf: str, u: str):
    w = a.get(wf, u)
    if not w:
        raise HTTPException(404, "Not found")
    return w


@app.get("/api/workflows")
def list_workflows(status: str | None = None, u: str = Depends(who)):
    rows = a.q(
        "SELECT * FROM workflows WHERE user=? AND (? IS NULL OR status=?) ORDER BY created DESC",
        u,
        status,
        status,
    )
    out = []
    for r in rows:
        st = json.loads(r["state"])
        n = st.get("notice") or {}
        out.append(
            {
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
                "priority": st.get("priority", "normal"),
                "deadline": st.get("deadline"),
                "stages": st.get("stages", []),
                "tasks": st.get("tasks", []),
            }
        )
    return out


@app.get("/api/workflows/{wf}")
def workflow(wf: str, u: str = Depends(who)):
    return need(wf, u)


@app.get("/api/workflows/{wf}/replay")
def workflow_replay(wf: str, u: str = Depends(who)):
    w = need(wf, u)
    events = a.q("SELECT * FROM audit WHERE user=? AND wf=? ORDER BY id", u, wf)
    return {"workflow": w, "events": events}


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


@app.get("/api/approvals")
def approvals(u: str = Depends(who)):
    return a.q("SELECT * FROM approvals WHERE user=? AND status='pending' ORDER BY created DESC", u)


@app.get("/api/approvals/history")
def approvals_history(u: str = Depends(who)):
    return a.q("SELECT * FROM approvals WHERE user=? ORDER BY created DESC", u)


@app.post("/api/approvals/{aid}")
def approve(aid: str, approve: bool, u: str = Depends(who)):
    if not a.decide(aid, u, approve):
        raise HTTPException(409, "Not pending")
    return {"ok": True}


@app.get("/api/applications")
def list_applications(u: str = Depends(who)):
    return a.q("SELECT * FROM applications WHERE user=? ORDER BY updated DESC", u)


@app.patch("/api/applications/{aid}")
def patch_application(aid: str, body: ApplicationPatch, u: str = Depends(who)):
    existing = a.q("SELECT * FROM applications WHERE id=? AND user=?", aid, u)
    if not existing:
        raise HTTPException(404, "Application not found")
    status = body.status if body.status is not None else existing[0]["status"]
    progress = body.progress if body.progress is not None else existing[0]["progress"]
    a.q("UPDATE applications SET status=?, progress=?, updated=? WHERE id=? AND user=?", status, progress, a.now(), aid, u)
    a.log(u, existing[0]["wf"], "tracker", "update_status", "ok", {"status": status, "progress": progress})
    return {"ok": True}


@app.get("/api/tasks")
def list_tasks(wf: str | None = None, u: str = Depends(who)):
    return a.q(
        "SELECT * FROM tasks WHERE user=? AND (? IS NULL OR wf=?) ORDER BY updated DESC",
        u,
        wf,
        wf,
    )


@app.get("/api/audit")
def audit(wf: str | None = None, status: str | None = None, u: str = Depends(who)):
    return a.q(
        "SELECT * FROM audit WHERE user=? AND (? IS NULL OR wf=?) AND (? IS NULL OR status=?) ORDER BY id DESC",
        u,
        wf,
        wf,
        status,
        status,
    )


@app.get("/api/analytics")
def analytics(u: str = Depends(who)):
    s = {r["status"]: r["n"] for r in a.q("SELECT status,COUNT(*) n FROM workflows WHERE user=? GROUP BY status", u)}
    total = sum(s.values())
    completed_or_waiting = s.get("completed", 0) + s.get("waiting_approval", 0)
    actions = a.q("SELECT COUNT(*) n FROM audit WHERE user=? AND agent='executor' AND status='ok'", u)[0]["n"]
    blocked = a.q("SELECT COUNT(*) n FROM audit WHERE user=? AND status='rejected'", u)[0]["n"]
    tasks_done = a.q("SELECT COUNT(*) n FROM tasks WHERE user=? AND status='done'", u)[0]["n"]
    pending_ap = a.q("SELECT COUNT(*) n FROM approvals WHERE user=? AND status='pending'", u)[0]["n"]
    success_rate = round((completed_or_waiting / total) * 100, 1) if total else 0.0
    return {
        "notices": total,
        "by_status": s,
        "tool_actions": actions,
        "tasks_completed": tasks_done,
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
    apps = list_applications(u)
    today_iso = date.today().isoformat()
    upcoming = [ap for ap in apps if ap.get("deadline") and ap["deadline"] != "unknown" and ap["deadline"] >= today_iso]
    upcoming.sort(key=lambda x: x["deadline"])
    recent = a.q("SELECT * FROM audit WHERE user=? ORDER BY id DESC LIMIT 12", u)
    return {
        "stats": stats,
        "upcoming_deadlines": upcoming[:5],
        "recent_activity": recent,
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
