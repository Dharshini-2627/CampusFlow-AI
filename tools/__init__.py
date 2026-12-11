import csv
import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any

from db import now, q
from safety import SafetyCheckpoint


def val(notice: dict[str, Any], key: str) -> str:
    item = notice.get(key) or {}
    return re.sub(r"[\r\n]+", " ", str(item.get("value", "unknown"))).strip() or "unknown"


def get_user_memories(user: str) -> list[dict[str, Any]]:
    return q("SELECT * FROM memories WHERE user=? ORDER BY updated DESC", user)


def get_user_feedback(user: str) -> list[dict[str, Any]]:
    return q("SELECT * FROM feedback WHERE user=? ORDER BY created DESC", user)


def get_memory_preferences(user: str) -> dict[str, str]:
    prefs: dict[str, str] = {}
    for m in get_user_memories(user):
        if m["kind"] in ("preference", "learned_rule"):
            prefs[m["key"]] = m["value"]
    return prefs


def upsert_memory(user: str, kind: str, key: str, value: str, source_wf: str = "-") -> str:
    existing = q("SELECT id FROM memories WHERE user=? AND kind=? AND key=?", user, kind, key)
    ts = now()
    if existing:
        mid = existing[0]["id"]
        q("UPDATE memories SET value=?, source_wf=?, updated=? WHERE id=?", value, source_wf, ts, mid)
        return mid
    mid = uuid.uuid4().hex[:10]
    q(
        "INSERT INTO memories(id,user,kind,key,value,source_wf,created,updated) VALUES(?,?,?,?,?,?,?,?)",
        mid,
        user,
        kind,
        key,
        value,
        source_wf,
        ts,
        ts,
    )
    return mid


def tracker_tool(u: str, wf: str, s: dict[str, Any]) -> str:
    n = s["notice"]
    wf_dir = SafetyCheckpoint.validate_workspace_path(u, wf)
    path = wf_dir.parent / "applications.csv"
    rows = (
        list(csv.reader(path.open(newline="", encoding="utf-8")))
        if path.exists()
        else [["id", "company", "role", "eligibility", "deadline", "priority", "status"]]
    )
    safe = lambda x: "'" + str(x) if str(x).startswith(("=", "+", "-", "@")) else str(x)
    company = val(n, "company")
    role = val(n, "role")
    elig = s["decision"]["verdict"]
    dl = s.get("deadline") or "unknown"
    prio = s.get("priority", "normal")
    route = s.get("route", "unknown")
    row = [wf] + [safe(x) for x in (company, role, elig, dl, prio, route)]
    rows = [r for r in rows if r and r[0] != wf] + [row]
    with path.open("w", newline="", encoding="utf-8") as f:
        csv.writer(f).writerows(rows)

    status_map = {
        "apply": "Ready to Apply",
        "verify": "Eligibility Pending",
        "skip": "Not Eligible",
        "closed": "Withdrawn",
        "duplicate": "Discovered",
    }
    progress_map = {"apply": 50, "verify": 35, "skip": 100, "closed": 100, "duplicate": 100}
    q(
        """INSERT OR REPLACE INTO applications
           (id,user,wf,company,role,eligibility,deadline,salary,skills,priority,status,progress,notes,apply_link,contact_email,updated)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        wf,
        u,
        wf,
        company,
        role,
        elig,
        dl,
        val(n, "salary"),
        val(n, "skills"),
        prio,
        status_map.get(route, "Discovered"),
        progress_map.get(route, 25),
        "",
        val(n, "link"),
        val(n, "email"),
        now(),
    )
    return path.name


def checklist_tool(u: str, wf: str, s: dict[str, Any]) -> str:
    wf_dir = SafetyCheckpoint.validate_workspace_path(u, wf)
    docs = val(s["notice"], "documents")
    items = (
        [d.strip() for d in docs.split(",") if d.strip()]
        if docs != "unknown"
        else ["Confirm required documents with placement cell"]
    )
    missing_skills = s.get("decision", {}).get("missing_skills", [])
    lines = [
        f"# Application Checklist: {val(s['notice'], 'company')} — {val(s['notice'], 'role')}",
        "",
        "## Required Documents",
    ]
    lines.extend(f"- [ ] {item}" for item in items)
    if missing_skills:
        lines.extend(["", "## Skill Gaps to Review"])
        lines.extend(f"- [ ] Review / highlight experience in: {sk}" for sk in missing_skills)
    if s.get("deadline"):
        lines.extend(["", f"**Deadline:** {s['deadline']}"])
    (wf_dir / "checklist.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return "checklist.md"


def calendar_tool(u: str, wf: str, s: dict[str, Any]) -> str:
    if not s.get("deadline"):
        return "skipped: no valid deadline"
    wf_dir = SafetyCheckpoint.validate_workspace_path(u, wf)
    d = date.fromisoformat(s["deadline"])
    esc = lambda x: x.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,")
    title = esc(f"Deadline: {val(s['notice'], 'company')} - {val(s['notice'], 'role')}")[:80]
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//CampusFlow//EN",
        "BEGIN:VEVENT",
        f"UID:{wf}@campusflow",
        f"DTSTAMP:{stamp}",
        f"DTSTART;VALUE=DATE:{d:%Y%m%d}",
        f"DTEND;VALUE=DATE:{d + timedelta(1):%Y%m%d}",
        f"SUMMARY:{title}",
        "BEGIN:VALARM",
        "TRIGGER:-P1D",
        "ACTION:DISPLAY",
        "DESCRIPTION:Application deadline tomorrow",
        "END:VALARM",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
    ]
    (wf_dir / "deadline.ics").write_bytes("\r\n".join(lines).encode("utf-8"))
    return "deadline.ics"


def draft_tool(u: str, wf: str, s: dict[str, Any]) -> str:
    to = re.search(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+", val(s["notice"], "email"))
    if not to:
        return "skipped: no valid recipient"
    wf_dir = SafetyCheckpoint.validate_workspace_path(u, wf)
    p, n = s.get("profile", {}), s["notice"]
    prefs = s.get("memory_prefs") or get_memory_preferences(u)
    student_name = p.get("name") or "Student"
    role = val(n, "role")
    company = val(n, "company")
    ask = "I would like to apply for" if s.get("route") == "apply" else "Could you please confirm my eligibility for"

    concise = prefs.get("email_style", "").lower() == "concise"
    portfolio = prefs.get("portfolio_url", "").strip()
    extra_note = prefs.get("email_note", "").strip()

    if concise:
        body_lines = [
            "Dear Placement Team,",
            "",
            f"{ask} {role} at {company} ({p.get('degree', 'Degree N/A')}, {p.get('department', 'Dept N/A')}, CGPA: {p.get('cgpa', 'N/A')}).",
        ]
    else:
        body_lines = [
            "Dear Placement Team,",
            "",
            f"{ask} the {role} role at {company}.",
            f"Degree: {p.get('degree', 'N/A')}",
            f"Department: {p.get('department', 'N/A')}",
            f"CGPA: {p.get('cgpa', 'N/A')}",
            f"Active Backlogs: {p.get('backlogs', 'N/A')}",
        ]
        skills = list(p.get("skills") or []) + list(p.get("technical_skills") or []) + list(p.get("programming_languages") or [])
        if skills:
            body_lines.append(f"Skills: {', '.join(dict.fromkeys(skills))}")

    if portfolio:
        body_lines.append(f"Portfolio / GitHub: {portfolio}")
    if extra_note:
        body_lines.append(extra_note)

    body_lines.extend(["", "Regards,", student_name])
    s["email"] = {
        "to": to[0],
        "subject": f"{role} - {student_name}",
        "body": "\n".join(body_lines),
    }
    (wf_dir / "draft.txt").write_text(
        "To: {to}\nSubject: {subject}\n\n{body}".format(**s["email"]),
        encoding="utf-8",
    )
    return "draft.txt"


def report_tool(u: str, wf: str, s: dict[str, Any]) -> str:
    wf_dir = SafetyCheckpoint.validate_workspace_path(u, wf)
    n = s["notice"]
    dec = s.get("decision", {})
    lines = [
        f"# CampusFlow AI Execution Report ({wf})",
        "",
        f"**Company:** {val(n, 'company')}",
        f"**Role:** {val(n, 'role')}",
        f"**Category:** {s.get('category', 'placement_notice')}",
        f"**Route:** {s.get('route', 'unknown')} | **Priority:** {s.get('priority', 'normal')}",
        f"**Eligibility Verdict:** {dec.get('verdict', 'unknown')}",
        "",
        "## Extracted Notice Fields & Evidence",
    ]
    for k, item in n.items():
        if k.startswith("_") or not isinstance(item, dict):
            continue
        lines.append(f"- **{k}**: `{item.get('value', 'unknown')}` (source: `{item.get('evidence') or 'none'}`)")

    if s.get("conflicts"):
        lines.extend(["", "## Detected Conflicts"])
        lines.extend(f"- {c}" for c in s["conflicts"])

    if s.get("missing_fields"):
        lines.extend(["", "## Missing Information", f"- {', '.join(s['missing_fields'])}"])

    if dec.get("checks"):
        lines.extend(["", "## Eligibility Reasoning"])
        for chk in dec["checks"]:
            status = "PASS" if chk["ok"] is True else "FAIL" if chk["ok"] is False else "VERIFY"
            lines.append(f"- [{status}] **{chk['check']}**: {chk['why']}")

    if dec.get("recommendations"):
        lines.extend(["", "## Recommendations"])
        lines.extend(f"- {rec}" for rec in dec["recommendations"])

    (wf_dir / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    return "report.md"


TOOLS: dict[str, Any] = {
    "tracker": tracker_tool,
    "checklist": checklist_tool,
    "calendar": calendar_tool,
    "draft": draft_tool,
    "report": report_tool,
}
