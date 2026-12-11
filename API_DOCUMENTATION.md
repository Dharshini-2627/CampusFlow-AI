# API Documentation — CampusFlow AI

All endpoints (except `/` and `/static/*`) accept an optional `X-User` header (default: `demo`, pattern: `[a-zA-Z0-9_]{1,30}`). Interactive OpenAPI docs are available at `/docs`.

## Profile & Memory
- `PUT /api/profile` — Save or update student profile (`name`, `degree`, `department`, `cgpa`, `backlogs`, `skills`).
- `GET /api/memory` — Retrieve profile, workflow history, persistent memories, and feedback.
- `DELETE /api/memory/profile?confirm=true` — Delete profile (requires `confirm=true`, else `409`).
- `GET /api/memory/items` — List persistent memories/preferences.
- `POST /api/memory/items` — Upsert a memory item (`kind`, `key`, `value`).
- `DELETE /api/memory/items/{mid}` — Delete a memory item.
- `GET /api/memory/feedback` — List submitted feedback.
- `POST /api/memory/feedback` — Submit feedback and auto-learn preference rules.

## Documents & Workflows
- `POST /api/documents` — Upload PDF, DOCX, or TXT notice (max 5 MB) and start background workflow.
- `POST /api/samples/{sample_name}` — Run built-in `notice.txt` or `notice.pdf`.
- `GET /api/workflows?status=...` — List workflows with optional status filter.
- `GET /api/workflows/{wf}` — Get full workflow state, 7-stage timeline, extraction, and decision.
- `GET /api/workflows/{wf}/replay` — Get workflow state and ordered audit events for replay.
- `POST /api/workflows/{wf}/{action}` — Control workflow: `pause`, `resume`, `retry`, or `cancel`.

## Applications, Tasks & Approvals
- `GET /api/applications` — List tracked applications.
- `PATCH /api/applications/{aid}` — Update application `status` or `progress`.
- `GET /api/tasks?wf=...` — List workflow tasks.
- `GET /api/approvals` — List pending human approvals.
- `GET /api/approvals/history` — List all approval decisions.
- `POST /api/approvals/{aid}?approve=true|false` — Approve (writes `outbox.eml`) or reject.

## Audit, Analytics & Files
- `GET /api/audit?wf=...&status=...` — Query audit log.
- `GET /api/analytics` — Automation KPIs, success rate, and before/after time metrics.
- `GET /api/dashboard` — Aggregated dashboard KPIs, upcoming deadlines, and recent activity.
- `GET /api/files/{wf}/{name}` — Download `checklist.md`, `deadline.ics`, `draft.txt`, `report.md`, `outbox.eml`, or `applications.csv`.
