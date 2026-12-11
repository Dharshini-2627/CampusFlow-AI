# CampusFlow AI — Autonomous College Notice-to-Action Agent (Track 1: Autopilot)

CampusFlow AI is an autonomous AI agent platform that transforms unstructured college placement notices and circulars (PDF, DOCX, TXT) into verified eligibility decisions, multi-step execution plans, generated artifacts, persistent memory, and human-approved actions.

## Quick Start

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --port 8000
```

- **Web Dashboard**: http://localhost:8000/
- **OpenAPI Docs**: http://localhost:8000/docs
- **Run Tests**: `python -m pytest -v`

## Autonomous 7-Stage Execution Loop

Every uploaded notice runs through a persisted, resumable 7-stage loop:

`OBSERVE` → `ANALYZE` → `PLAN` → `VALIDATE` → `EXECUTE` → `VERIFY` → `REMEMBER`

1. **OBSERVE**: Reads PDF/DOCX/TXT and strips prompt-injection lines via `SafetyCheckpoint`.
2. **ANALYZE**: Extracts structured fields with source-line evidence (never hallucinating unknowns), detects conflicting values, and loads profile + learned memory.
3. **PLAN**: Compares profile against notice criteria, checks duplicates, assigns priority/route, and builds a multi-step tool plan.
4. **VALIDATE**: Runs centralized `SafetyCheckpoint` permission, user authorization, and workspace isolation checks.
5. **EXECUTE**: Runs allowlisted tools (`tracker`, `checklist`, `calendar`, `draft`, `report`) with 3x retry on transient `OSError`.
6. **VERIFY**: Confirms generated artifacts exist on disk and database records (`applications`, `tasks`) are synced.
7. **REMEMBER**: Persists workflow outcomes in `memories` and gates outbound email behind human approval (`waiting_approval`).

## Project Structure

- `app.py` — FastAPI server, static file serving, and REST API endpoints.
- `agent.py` — 7-stage autonomous execution loop, extraction, eligibility, planning, and approval decisioning.
- `safety.py` — Centralized `SafetyCheckpoint` (injection filter, redaction, allowlist, path isolation).
- `tools.py` — Modular tool implementations (`tracker`, `checklist`, `calendar`, `draft`, `report`, memory helpers).
- `db.py` — SQLite WAL persistence (`profiles`, `workflows`, `approvals`, `audit`, `applications`, `tasks`, `memories`, `feedback`).
- `static/` — Enterprise 8-page white/navy SaaS UI (`index.html`, `styles.css`, `types.d.ts`, `js/api.js`, `js/charts.js`, `js/app.js`).
- `test_app.py` — 12 automated pytest integration and safety tests.
