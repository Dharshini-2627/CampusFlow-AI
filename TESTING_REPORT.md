# Testing Report — CampusFlow AI

## Automated Test Suite (`test_app.py`)

Executed with `.venv\Scripts\python.exe -m pytest -v`:
- **Result**: **12 passed** in 32.16s (0 failed).

### Test Coverage
1. `test_end_to_end_and_approval` — Full upload -> 7-stage pipeline -> artifacts (`checklist.md`, `deadline.ics`, `draft.txt`, `report.md`) -> injection rejection logged -> intruder approval blocked -> user approval creates `outbox.eml`.
2. `test_pdf_and_unknowns` — PyMuPDF PDF extraction, zero-hallucination `unknown` defaults, `needs_verification` routing.
3. `test_not_eligible_gets_no_email` — Ineligible student (`cgpa: 6.0`) routed to `skip` with no email draft.
4. `test_pause_resume_persisted` — Mid-run stop (`limit=2`) persists `step == 2` and resumes to `waiting_approval`.
5. `test_failure_retry_then_recover` — Simulates `OSError` on `calendar` tool, verifies 3 retries logged, `failed` status, and recovery on resume.
6. `test_permissions_and_isolation` — Workspace traversal (`..`) blocked, cross-user workflow access returns `404`, unconfirmed profile delete returns `409`.
7. `test_seven_stage_loop_and_db_records` — Verifies all 7 stages (`OBSERVE`..`REMEMBER`) and `applications` + `tasks` DB persistence.
8. `test_conflict_detection_and_docx` — Verifies DOCX parsing and conflicting field value detection.
9. `test_invalid_and_empty_documents` — Verifies HTTP `400` on unsupported extension, empty text, and corrupt PDF.
10. `test_safety_checkpoint_and_redaction` — Verifies API key redaction and `SafetyError` on unauthorized/external tools.
11. `test_memory_feedback_learning` — Verifies feedback submission creates a `learned_rule` that adapts subsequent email drafts and recommendations.
12. `test_approval_rejection_and_replay_and_cancel` — Verifies approval rejection, workflow replay, workflow cancellation, and `/api/dashboard`.

## Live Server Verification (`http://localhost:8000/`)

Verified live Uvicorn server endpoints (`/`, `/static/styles.css`, `/static/js/app.js`, `/api/profile`, `/api/samples/notice.txt`, `/api/workflows/{wf}`, `/api/approvals/{wf}?approve=true`, `/api/dashboard`):
- All 7 stages executed (`OBSERVE`, `ANALYZE`, `PLAN`, `VALIDATE`, `EXECUTE`, `VERIFY`, `REMEMBER`).
- Duplicate notice detection verified on repeat submission (`route=duplicate`).
- Blocked prompt injection counted (`blocked_injections: 1`), `success_rate: 100.0%`.
