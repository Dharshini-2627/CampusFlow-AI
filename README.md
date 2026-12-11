# CampusFlow AI: notice-to-action agent (Track 1: Autopilot)

## Run
    python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
    pip install -r requirements.txt
    uvicorn app:app --port 8000      # UI: http://localhost:8000  API docs: /docs
    python -m pytest -q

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
Six automated tests in `test_app.py`. Run them and paste your output into the submission.

## Demo (under 3 minutes)
1. Save a synthetic profile (B.Tech, CSE, CGPA 8, 0 backlogs).
2. Upload `samples/notice.pdf`; show evidence, eligibility and plan.
3. Open the checklist and ICS file; point out the rejected injection line in `/api/audit`.
4. Approve the email; show audit log and analytics.
5. Set CGPA to 6 under a new notice to show different routing.

## Limitations
- `X-User` header separates data but is not authentication. Local use only.
- Rule extraction needs `Label: value` lines; no OCR. Injection filter is pattern-based and can be bypassed.
- No real email sending or calendar sync. Time saved is an estimate.
- Not built: React/TypeScript dashboard and its separate pages, charts, SQLAlchemy, user feedback.

## Credits
FastAPI, Pydantic, Uvicorn, PyMuPDF (AGPL), python-docx, HTTPX, pytest. Built with AI assistance (Claude).
