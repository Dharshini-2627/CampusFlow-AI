# CampusFlow AI: hackathon write-up

## Problem
Students read each placement notice, check eligibility, note the deadline, list documents and write an email by hand.

## Architecture
Upload (PDF/DOCX/TXT) -> Shield -> Extract -> Eligibility -> Plan/route -> Allowlisted tools -> Verify -> SQLite memory + audit -> Human approval.
- `agent.py`: loop, tools, persistence. `app.py`: API. `static/index.html`: UI.
- Tables: profiles, workflows (state, tasks), approvals, audit.
- State is saved after each step; interrupted runs resume on restart. File errors are retried 3 times.
- Routing: eligible -> apply; unclear -> ask placement cell; ineligible, expired or duplicate -> no email.
- Every extracted value carries its source line; without one it is `unknown`.

## Safety
Instruction-like lines are removed and logged; document text cannot choose tools or approve anything; files stay in `workspace/`; email needs approval and is only written to a local `.eml` outbox.

## Evidence
Clean virtual-env install, 6 automated tests and a live run on the synthetic PDF:
```
......                                                                   [100%]
6 passed in 1.04s
"status":"pending"
{"ok":true}
shield injection_filter rejected
document extract ok
eligibility compare ok
planner plan ok
executor tracker ok
executor checklist ok
executor calendar ok
executor draft ok
checkpoint send_email pending
checkpoint send_email approved
{"notices":1,"by_status":{"completed":1},"tool_actions":4,"estimated_minutes_saved":12,"assumption":"3 manual minutes per tool action (estimate, not measured)"}
/tmp/ws/files/demo:
8fa9f8df0f
applications.csv

/tmp/ws/files/demo/8fa9f8df0f:
```
The browser UI was not tested. Gemini was not tested.

## Limitations
- `X-User` header separates data but is not authentication. Local use only.
- Rule extraction needs `Label: value` lines; no OCR. Injection filter is pattern-based and can be bypassed.
- No real email sending or calendar sync. Time saved is an estimate.
- Not built: React/TypeScript dashboard and its separate pages, charts, SQLAlchemy, user feedback.

## Credits
FastAPI, Pydantic, Uvicorn, PyMuPDF (AGPL), python-docx, HTTPX, pytest. Built with AI assistance (Claude).
