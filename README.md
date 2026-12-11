# CampusFlow AI — Autonomous College Notice-to-Action Agent (Track 1: Autopilot)

CampusFlow AI is a full-stack autonomous AI agent platform that transforms college placement notices and circulars (PDF, DOCX, TXT) into verified eligibility decisions, multi-step execution plans, tracked applications, tasks, calendar events, reports, persistent memory, and human-approved actions.

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS, Framer Motion, Lucide React, Recharts (`frontend/`)
- **Backend**: Python 3.13, FastAPI, Pydantic, SQLAlchemy (`backend/`, `app.py`, `agent.py`)
- **AI Agents & Tools**: 6 specialized agents (`ai_agents/`), 15 schema-validated tools (`tools/registry.py`), centralized `SafetyCheckpoint` (`safety.py`)
- **Database**: SQLite (WAL mode) with relational foreign keys and safe additive migrations (`database/models.py`)
- **Document Processing**: PyMuPDF (PDF), python-docx (DOCX), UTF-8 TXT (`document_processing/`)

## Installation & Running

### Backend & Production UI
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --port 8000
```

### Frontend Development / Build
```bash
cd frontend
npm install
npm run build   # outputs to frontend/dist (served automatically at http://localhost:8000/)
npm run dev     # optional Vite dev server at http://localhost:5173
```

### Tests
```bash
# Backend + 15-step Integration Tests (16 tests)
python -m pytest -v

# Frontend Component & Navigation Tests
cd frontend && npm test
```

## Access
- **Web App**: http://localhost:8000/
- **OpenAPI / Swagger Docs**: http://localhost:8000/docs
