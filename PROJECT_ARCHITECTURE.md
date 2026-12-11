# Project Architecture — CampusFlow AI

## System Overview

CampusFlow AI is structured as a modular, safety-first autonomous agent platform with SQLite persistence and an 8-page SPA frontend.

```
Upload (PDF/DOCX/TXT)
   │
   ▼
[1. OBSERVE]  SafetyCheckpoint.sanitize_document() -> strips injections, logs rejected lines
   │
   ▼
[2. ANALYZE]  extract() + conflict/missing detection + load profile & memories
   │
   ▼
[3. PLAN]     eligibility() + duplicate check + route/priority + task plan
   │
   ▼
[4. VALIDATE] SafetyCheckpoint pre-flight check (user auth, workspace path, tool allowlist)
   │
   ▼
[5. EXECUTE]  SafetyCheckpoint.execute_tool() -> tracker, checklist, calendar, draft, report
   │            (3x retry on transient OSError; persistent step state)
   ▼
[6. VERIFY]   Verify workspace artifacts & SQLite tables (applications, tasks)
   │
   ▼
[7. REMEMBER] Store outcome in memories -> Human Approval Gate (waiting_approval) or completed
```

## Module Responsibilities

- **`db.py`**: Manages SQLite connection (`WAL` mode) and schema for `profiles`, `workflows`, `approvals`, `audit`, `applications`, `tasks`, `memories`, and `feedback`.
- **`safety.py`**: Houses `SafetyCheckpoint`, enforcing input sanitization, PII/secret redaction, user ID validation, workspace path containment, tool allowlisting, and human-approval gating.
- **`tools.py`**: Implements modular agent tools (`tracker_tool`, `checklist_tool`, `calendar_tool`, `draft_tool`, `report_tool`) and persistent memory/feedback helpers.
- **`agent.py`**: Orchestrates the 7-stage loop (`run`), workflow lifecycle (`create`, `get`, `save`, `cancel`), extraction (`extract`), eligibility (`eligibility`), planning (`plan`), and approval execution (`decide`).
- **`app.py`**: Exposes FastAPI endpoints, startup recovery for `interrupted`/`running`/`queued` workflows, and static asset serving.
- **`static/`**: Modular ES6 frontend with `types.d.ts`, `api.js`, `charts.js`, `app.js`, and `styles.css`.
