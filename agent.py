import json
import logging
import re
import time
import uuid
from datetime import datetime
from email.message import EmailMessage
from typing import Any

from ai_agents import (
    FIELDS,
    DocumentIntelligenceAgent,
    EligibilityAgent,
    ExecutionAgent,
    MemoryAgent,
    PlanningAgent,
    VerificationAgent,
)
from db import WS, db, log, now, q
from safety import INJECTION, SafetyCheckpoint
from tools import TOOLS, val

logger = logging.getLogger("campusflow.agent")

STAGE_NAMES = ["OBSERVE", "ANALYZE", "PLAN", "VALIDATE", "EXECUTE", "VERIFY", "REMEMBER"]


def shield(text: str) -> tuple[str, list[dict[str, str]]]:
    return SafetyCheckpoint.sanitize_document(text)


def parse_date(s: str | None) -> str | None:
    cleaned = re.sub(r"(\d)(st|nd|rd|th)\b", r"\1", (s or "").strip())
    # Strip trailing time/timezone like ", 5:00 PM IST"
    cleaned = re.split(r",\s*\d{1,2}:\d{2}", cleaned)[0].strip()
    for f in ("%Y-%m-%d", "%d %B %Y", "%d %b %Y", "%B %d, %Y", "%d/%m/%Y", "%d-%m-%Y"):
        try:
            return datetime.strptime(cleaned, f).date().isoformat()
        except ValueError:
            pass
    return None


def gemini(text: str) -> dict[str, Any]:
    return DocumentIntelligenceAgent.gemini_extract(text)


def extract(text: str) -> dict[str, Any]:
    """Every value carries the source line that supports it; no evidence means unknown."""
    return DocumentIntelligenceAgent.extract(text)


def split(s: str | None) -> set[str]:
    return EligibilityAgent.split(s)


def eligibility(
    n: dict[str, Any],
    p: dict[str, Any],
    text: str = "",
    prefs: dict[str, str] | None = None,
) -> dict[str, Any]:
    return EligibilityAgent.evaluate(n, p, text, prefs)


def folder(user: str, wf: str):
    return SafetyCheckpoint.validate_workspace_path(user, wf)


def plan(s: dict[str, Any]) -> None:
    PlanningAgent.build_plan(s)


def save(wf: str, **kw: Any) -> None:
    q(f"UPDATE workflows SET {','.join(k + '=?' for k in kw)} WHERE id=?", *kw.values(), wf)


def create(user: str, text: str, filename: str = "notice", doc_id: str | None = None) -> str:
    SafetyCheckpoint.validate_user(user)
    wf = uuid.uuid4().hex[:10]
    ts = now()
    initial_state = {
        "text": text,
        "filename": filename,
        "doc_id": doc_id,
        "uploaded_at": ts,
        "stages": [
            {"stage": name, "status": "pending", "summary": "Pending", "ts": "", "duration_ms": 0}
            for name in STAGE_NAMES
        ],
        "reasoning": [],
    }
    q(
        "INSERT INTO workflows(id,user,status,step,state,created) VALUES(?,?,?,?,?,?)",
        wf,
        user,
        "queued",
        0,
        json.dumps(initial_state),
        ts,
    )
    log(user, wf, "runner", "create", "ok", {"filename": filename, "doc_id": doc_id})
    return wf


def get(wf: str, user: str) -> dict[str, Any] | None:
    r = q("SELECT * FROM workflows WHERE id=? AND user=?", wf, user)
    if r:
        return {**r[0], "state": json.loads(r[0]["state"])}
    return None


def _record_stage(s: dict[str, Any], stage: str, status: str, summary: str, duration_ms: int = 0) -> None:
    stages = s.setdefault("stages", [])
    entry = {
        "stage": stage,
        "status": status,
        "summary": summary,
        "ts": now(),
        "duration_ms": duration_ms,
    }
    idx = next((i for i, x in enumerate(stages) if x["stage"] == stage), None)
    if idx is not None:
        stages[idx] = entry
    else:
        stages.append(entry)


def _sync_tasks_table(user: str, wf: str, tasks: list[dict[str, Any]], deadline: str = "") -> None:
    ts = now()
    for t in tasks:
        tid = f"{wf}_{t['tool']}"
        q(
            """INSERT OR REPLACE INTO tasks(id,user,wf,title,description,tool,priority,deadline,status,result,created,updated)
               VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
            tid,
            user,
            wf,
            f"Run {t['tool']}",
            f"Autonomous step: {t['tool']}",
            t["tool"],
            t.get("priority", "Medium"),
            deadline or "",
            t.get("status", "pending"),
            t.get("result", ""),
            ts,
            ts,
        )


def cancel(wf: str, user: str) -> bool:
    w = get(wf, user)
    if not w or w["status"] in ("completed", "cancelled"):
        return False
    save(wf, status="cancelled", pause=0)
    log(user, wf, "runner", "cancel", "ok", "Workflow cancelled by user")
    return True


def reevaluate(wf: str, user: str) -> dict[str, Any] | None:
    """Re-evaluate eligibility against latest saved profile without re-uploading the document."""
    w = get(wf, user)
    if not w or not w["state"].get("notice"):
        return None
    s = w["state"]
    row = q("SELECT data FROM profiles WHERE user=?", user)
    s["profile"] = json.loads(row[0]["data"]) if row else {}
    s["memory_prefs"], s["feedback_history"] = MemoryAgent.load_context(user)
    s["decision"] = EligibilityAgent.evaluate(s["notice"], s["profile"], s.get("text", ""), s.get("memory_prefs"))
    PlanningAgent.build_plan(s)
    _sync_tasks_table(user, wf, s["tasks"], s.get("deadline") or "")
    for t in s["tasks"]:
        res = ExecutionAgent.execute(user, wf, t["tool"], s, TOOLS)
        t.update(status="done", result=res)
    _sync_tasks_table(user, wf, s["tasks"], s.get("deadline") or "")
    _record_stage(s, "PLAN", "done", f"Re-evaluated eligibility: {s['decision']['verdict']} (route={s['route']}).")

    if "email" in s and s["route"] in ("apply", "verify"):
        q(
            """INSERT OR REPLACE INTO approvals(id,user,wf,action_name,requesting_agent,reason,risk_level,payload,status,created)
               VALUES(?,?,?,?,?,?,?,?,?,?)""",
            wf, user, wf, "send_email", ExecutionAgent.name,
            f"Send application/inquiry email to {s['email']['to']}", "high",
            json.dumps(s["email"]), "pending", now(),
        )
        _record_stage(s, "EXECUTE", "waiting_approval", "Local artifacts updated; send_email awaiting human approval.")
        _record_stage(s, "VERIFY", "pending", "Waiting for approval before final verification")
        _record_stage(s, "REMEMBER", "pending", "Waiting for completion")
        save(wf, status="waiting_approval", state=json.dumps(s))
    else:
        s.pop("email", None)
        _record_stage(s, "EXECUTE", "done", "Re-evaluated and executed permitted tools.")
        verified = VerificationAgent.verify_artifacts(user, wf, s)
        _record_stage(s, "VERIFY", "done", f"Verified {len(verified)} artifact(s).")
        MemoryAgent.remember_outcome(user, wf, s)
        _record_stage(s, "REMEMBER", "done", "Updated persistent memory.")
        save(wf, status="completed", state=json.dumps(s))

    log(user, wf, EligibilityAgent.name, "reevaluate", "ok", {"verdict": s["decision"]["verdict"], "route": s["route"]})
    return get(wf, user)


def run(wf: str, user: str, limit: int = 100) -> None:
    if not q(
        "UPDATE workflows SET status='running', pause=0 WHERE id=? AND user=? AND status IN ('queued','paused','interrupted','failed')",
        wf,
        user,
    ):
        return

    exec_id = uuid.uuid4().hex[:8]
    for _ in range(limit):
        w = get(wf, user)
        if not w:
            return
        s, step = w["state"], w["step"]
        if w["pause"]:
            save(wf, status="paused")
            log(user, wf, "runner", "pause", "ok", execution_id=exec_id)
            return

        task = None
        finished = False
        t_start = time.monotonic()

        try:
            for attempt in range(1, 4):
                try:
                    if step == 0:
                        # STAGE 0: OBSERVE
                        clean_text, bad = SafetyCheckpoint.sanitize_document(s["text"], user, wf)
                        s["text"] = clean_text
                        s["rejected_injections"] = bad
                        s["doc_stats"] = {
                            "chars": len(clean_text),
                            "lines": len(clean_text.splitlines()),
                            "blocked_lines": len(bad),
                        }
                        summary = f"Observed {s['doc_stats']['lines']} lines; blocked {len(bad)} injection line(s)."
                        _record_stage(s, "OBSERVE", "done", summary, int((time.monotonic() - t_start) * 1000))
                        s.setdefault("reasoning", []).append(summary)
                        agent, tool, out = "shield", "observe", s["doc_stats"]

                    elif step == 1:
                        # STAGE 1: ANALYZE
                        s["category"] = DocumentIntelligenceAgent.classify(s["text"])
                        s["notice"] = DocumentIntelligenceAgent.extract(s["text"])
                        s["conflicts"] = s["notice"].get("_conflicts", {}).get("value", [])
                        s["missing_fields"] = [
                            k for k in FIELDS if s["notice"].get(k, {}).get("value") == "unknown"
                        ]
                        s["deadline"] = parse_date(s["notice"]["deadline"]["value"])
                        row = q("SELECT data FROM profiles WHERE user=?", user)
                        s["profile"] = json.loads(row[0]["data"]) if row else {}
                        s["memory_prefs"], s["feedback_history"] = MemoryAgent.load_context(user)
                        if s.get("doc_id"):
                            q(
                                "UPDATE documents SET category=?, status='processed', extracted_json=?, ai_analysis=?, updated=? WHERE id=? AND user=?",
                                s["category"],
                                json.dumps(s["notice"]),
                                json.dumps({"conflicts": s["conflicts"], "missing_fields": s["missing_fields"]}),
                                now(),
                                s["doc_id"],
                                user,
                            )
                        summary = (
                            f"Classified as {s['category']}; extracted {val(s['notice'], 'company')} ({val(s['notice'], 'role')}); "
                            f"{len(s['missing_fields'])} unknown(s), {len(s['conflicts'])} conflict(s)."
                        )
                        _record_stage(s, "ANALYZE", "done", summary, int((time.monotonic() - t_start) * 1000))
                        s.setdefault("reasoning", []).append(summary)
                        agent, tool, out = DocumentIntelligenceAgent.name, "extract", s["notice"]

                    elif step == 2:
                        # STAGE 2: PLAN
                        s["decision"] = EligibilityAgent.evaluate(s["notice"], s["profile"], s["text"], s.get("memory_prefs"))
                        key = (val(s["notice"], "company"), val(s["notice"], "role"))
                        old = [
                            json.loads(r["state"])
                            for r in q(
                                "SELECT state FROM workflows WHERE user=? AND id!=? AND status IN ('completed','waiting_approval')",
                                user,
                                wf,
                            )
                        ]
                        PlanningAgent.build_plan(s)
                        if "unknown" not in key and any(
                            o.get("notice") and (val(o["notice"], "company"), val(o["notice"], "role")) == key for o in old
                        ):
                            s["route"], s["tasks"] = "duplicate", [{"tool": "report", "after": None, "status": "pending", "priority": s["priority"]}]
                        _sync_tasks_table(user, wf, s["tasks"], s.get("deadline") or "")
                        summary = (
                            f"Eligibility: {s['decision']['verdict']}. Route: {s['route']} "
                            f"(priority={s['priority']}), {len(s['tasks'])} planned tool(s)."
                        )
                        _record_stage(s, "PLAN", "done", summary, int((time.monotonic() - t_start) * 1000))
                        s.setdefault("reasoning", []).append(summary)
                        agent, tool, out = PlanningAgent.name, "plan", {"route": s["route"], "priority": s["priority"], "tasks": s["tasks"]}

                    elif step == 3:
                        # STAGE 3: VALIDATE
                        SafetyCheckpoint.validate_user(user)
                        SafetyCheckpoint.validate_workspace_path(user, wf)
                        for planned in s.get("tasks", []):
                            SafetyCheckpoint.validate_tool_permission(planned["tool"], TOOLS)
                        summary = f"SafetyCheckpoint validated {len(s.get('tasks', []))} allowlisted tool(s) and workspace isolation."
                        _record_stage(s, "VALIDATE", "done", summary, int((time.monotonic() - t_start) * 1000))
                        s.setdefault("reasoning", []).append(summary)
                        agent, tool, out = "safety", "validate_plan", {"validated_tools": [t["tool"] for t in s.get("tasks", [])]}

                    else:
                        # STAGE 4: EXECUTE
                        task = next((t for t in s.get("tasks", []) if t["status"] != "done"), None)
                        if not task:
                            if "email" in s:
                                _record_stage(
                                    s,
                                    "EXECUTE",
                                    "waiting_approval",
                                    f"Prepared draft for {s['email']['to']}; external send_email paused for human approval.",
                                    int((time.monotonic() - t_start) * 1000),
                                )
                                _record_stage(s, "VERIFY", "pending", "Waiting for approval decision before final verification.")
                                _record_stage(s, "REMEMBER", "pending", "Waiting for workflow completion.")
                            else:
                                _record_stage(
                                    s,
                                    "EXECUTE",
                                    "done",
                                    "All permitted tools executed.",
                                    int((time.monotonic() - t_start) * 1000),
                                )
                                verified = VerificationAgent.verify_artifacts(user, wf, s)
                                _record_stage(
                                    s,
                                    "VERIFY",
                                    "done",
                                    f"VerificationAgent verified {len(verified)} artifact(s) and SQLite state.",
                                    int((time.monotonic() - t_start) * 1000),
                                )
                                MemoryAgent.remember_outcome(user, wf, s)
                                _record_stage(
                                    s,
                                    "REMEMBER",
                                    "done",
                                    "MemoryAgent persisted workflow outcome and context.",
                                    int((time.monotonic() - t_start) * 1000),
                                )
                            finished = True
                            break

                        result = ExecutionAgent.execute(user, wf, task["tool"], s, TOOLS)
                        task.update(status="done", result=result)
                        _sync_tasks_table(user, wf, s["tasks"], s.get("deadline") or "")
                        _record_stage(
                            s,
                            "EXECUTE",
                            "running",
                            f"Executed {task['tool']} -> {result}",
                            int((time.monotonic() - t_start) * 1000),
                        )
                        agent, tool, out = "executor", task["tool"], result
                    break
                except OSError as e:
                    log(user, wf, "runner", "retry", "failed", f"attempt {attempt}: {e}", execution_id=exec_id)
                    if attempt == 3:
                        raise
                    time.sleep(0.2 * attempt)
        except Exception as e:
            failed_stage = STAGE_NAMES[min(step, 4)]
            _record_stage(s, failed_stage, "failed", f"Failed: {e}")
            save(wf, status="failed", state=json.dumps(s))
            if s.get("doc_id"):
                q("UPDATE documents SET status='failed', error_detail=?, updated=? WHERE id=? AND user=?", str(e), now(), s["doc_id"], user)
            log(user, wf, "runner", task["tool"] if task else f"step{step}", "failed", str(e), execution_id=exec_id)
            return

        if finished:
            save(wf, state=json.dumps(s))
            break
        save(wf, step=step + 1, state=json.dumps(s))
        log(user, wf, agent, tool, "ok", out, execution_id=exec_id)
    else:
        save(wf, status="paused")
        return

    if "email" in s:
        q(
            """INSERT OR IGNORE INTO approvals(id,user,wf,action_name,requesting_agent,reason,risk_level,payload,status,created)
               VALUES(?,?,?,?,?,?,?,?,?,?)""",
            wf,
            user,
            wf,
            "send_email",
            ExecutionAgent.name,
            f"Send application/inquiry email to {s['email']['to']}",
            "high",
            json.dumps(s["email"]),
            "pending",
            now(),
        )
        save(wf, status="waiting_approval")
        log(user, wf, "checkpoint", "send_email", "pending", s["email"]["to"], execution_id=exec_id)
    else:
        save(wf, status="completed")
        log(user, wf, "runner", "complete", "ok", {"route": s.get("route")}, execution_id=exec_id)


def decide(aid: str, user: str, approve: bool) -> bool:
    r = q("SELECT * FROM approvals WHERE id=? AND user=?", aid, user)
    if not r or not q(
        "UPDATE approvals SET status=? WHERE id=? AND status='pending'",
        "approved" if approve else "rejected",
        aid,
    ):
        return False
    wf = r[0]["wf"]
    w = get(wf, user)
    s = w["state"] if w else {}

    if approve:
        d = json.loads(r[0]["payload"])
        m = EmailMessage()
        m["To"], m["Subject"] = d["to"], d["subject"]
        m.set_content(d["body"])
        outbox_path = folder(user, wf) / "outbox.eml"
        outbox_path.write_bytes(bytes(m))
        q("UPDATE applications SET status='Applied', progress=100, updated=? WHERE wf=? AND user=?", now(), wf, user)
        _record_stage(s, "EXECUTE", "done", f"Approved and wrote outbox.eml for {d['to']}.")
        verified = VerificationAgent.verify_artifacts(user, wf, s)
        if outbox_path.exists():
            verified.append("outbox.eml")
        _record_stage(s, "VERIFY", "done", f"Verified {len(verified)} artifact(s) including outbox.eml.")
    else:
        q("UPDATE applications SET status='Rejected', updated=? WHERE wf=? AND user=?", now(), wf, user)
        _record_stage(s, "EXECUTE", "blocked", "External send_email action rejected by human reviewer.")
        verified = VerificationAgent.verify_artifacts(user, wf, s)
        _record_stage(s, "VERIFY", "done", f"Verified {len(verified)} non-email artifact(s); email not sent.")

    if s.get("notice"):
        MemoryAgent.remember_outcome(user, wf, s)
    _record_stage(s, "REMEMBER", "done", "MemoryAgent persisted final workflow outcome.")

    log(
        user,
        wf,
        "checkpoint",
        "send_email",
        "approved" if approve else "rejected",
        "Saved to local outbox; not transmitted" if approve else "Rejected by user",
    )
    save(wf, status="completed", state=json.dumps(s))
    return True
