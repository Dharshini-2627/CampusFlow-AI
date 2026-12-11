import io, json, re, threading
from contextlib import asynccontextmanager
import fitz, docx
from fastapi import FastAPI, UploadFile, HTTPException, Header, BackgroundTasks, Depends
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
import agent as a

@asynccontextmanager
async def life(app):
    a.q("UPDATE workflows SET status='interrupted' WHERE status IN ('running','queued')")
    for w in a.q("SELECT id,user FROM workflows WHERE status='interrupted'"):
        threading.Thread(target=a.run, args=(w["id"], w["user"]), daemon=True).start()
    yield

app = FastAPI(title="CampusFlow AI", lifespan=life)

def who(x_user: str = Header("demo")):
    # Local demo identity, NOT authentication.
    if not re.fullmatch(r"[a-zA-Z0-9_]{1,30}", x_user): raise HTTPException(400, "Bad user id")
    return x_user

class Profile(BaseModel):
    name: str = ""; degree: str = ""; department: str = ""
    cgpa: float | None = Field(None, ge=0, le=10)
    backlogs: int | None = Field(None, ge=0)
    skills: list[str] = []

def read(name, data):
    ext = name.lower().rsplit(".", 1)[-1]
    if ext == "pdf":
        with fitz.open(stream=data, filetype="pdf") as d: return "\n".join(p.get_text() for p in d)
    if ext == "docx": return "\n".join(p.text for p in docx.Document(io.BytesIO(data)).paragraphs)
    if ext == "txt": return data.decode("utf-8", "replace")
    raise ValueError("Use PDF, DOCX or TXT")

@app.get("/")
def home(): return FileResponse("static/index.html")

@app.put("/api/profile")
def put_profile(p: Profile, u=Depends(who)):
    a.q("INSERT OR REPLACE INTO profiles VALUES(?,?)", u, p.model_dump_json()); return p

@app.get("/api/memory")
def memory(u=Depends(who)):
    r = a.q("SELECT data FROM profiles WHERE user=?", u)
    return {"profile": json.loads(r[0]["data"]) if r else None, "history": a.q("SELECT id,status,created FROM workflows WHERE user=?", u)}

@app.delete("/api/memory/profile")
def forget(confirm: bool = False, u=Depends(who)):
    if not confirm: raise HTTPException(409, "Pass confirm=true")
    a.q("DELETE FROM profiles WHERE user=?", u); a.log(u, "-", "memory", "delete_profile", "ok"); return {"deleted": True}

@app.post("/api/documents")
async def upload(file: UploadFile, bg: BackgroundTasks, u=Depends(who)):
    data = await file.read(5_000_001)
    if len(data) > 5_000_000: raise HTTPException(413, "Limit is 5 MB")
    try: text = read(file.filename, data)
    except Exception as e: raise HTTPException(400, f"Cannot read file: {e}")
    if not text.strip(): raise HTTPException(400, "No text found (scanned PDFs are unsupported)")
    wf = a.create(u, text); bg.add_task(a.run, wf, u); return {"id": wf}

def need(wf, u):
    w = a.get(wf, u)
    if not w: raise HTTPException(404, "Not found")
    return w

@app.get("/api/workflows/{wf}")
def workflow(wf: str, u=Depends(who)): return need(wf, u)

@app.post("/api/workflows/{wf}/{action}")
def control(wf: str, action: str, bg: BackgroundTasks, u=Depends(who)):
    need(wf, u)
    if action not in ("pause", "resume"): raise HTTPException(404, "Unknown action")
    a.save(wf, pause=int(action == "pause"))
    if action == "resume": bg.add_task(a.run, wf, u)
    return {"ok": True}

@app.get("/api/approvals")
def approvals(u=Depends(who)): return a.q("SELECT * FROM approvals WHERE user=? AND status='pending'", u)

@app.post("/api/approvals/{aid}")
def approve(aid: str, approve: bool, u=Depends(who)):
    if not a.decide(aid, u, approve): raise HTTPException(409, "Not pending")
    return {"ok": True}

@app.get("/api/audit")
def audit(wf: str | None = None, u=Depends(who)):
    return a.q("SELECT * FROM audit WHERE user=? AND (? IS NULL OR wf=?) ORDER BY id", u, wf, wf)

@app.get("/api/analytics")
def analytics(u=Depends(who)):
    s = {r["status"]: r["n"] for r in a.q("SELECT status,COUNT(*) n FROM workflows WHERE user=? GROUP BY status", u)}
    actions = a.q("SELECT COUNT(*) n FROM audit WHERE user=? AND agent='executor' AND status='ok'", u)[0]["n"]
    return {"notices": sum(s.values()), "by_status": s, "tool_actions": actions, "estimated_minutes_saved": actions * 3, "assumption": "3 manual minutes per tool action (estimate, not measured)"}

@app.get("/api/files/{wf}/{name}")
def files(wf: str, name: str, u=Depends(who)):
    need(wf, u)
    if name not in ("checklist.md", "deadline.ics", "draft.txt", "outbox.eml", "applications.csv"): raise HTTPException(404)
    path = a.folder(u, wf); path = (path.parent if name.endswith(".csv") else path) / name
    if not path.exists(): raise HTTPException(404)
    return FileResponse(path, filename=name)
