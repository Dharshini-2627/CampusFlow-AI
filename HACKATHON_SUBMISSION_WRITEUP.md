# CampusFlow AI — Hackathon Submission Write-Up (Track 1: Autopilot)

## Problem
College placement notices arrive as unstructured PDFs, DOCX files, and text circulars. Students manually read each notice, verify eligibility against CGPA/backlogs/branch, track deadlines, assemble document checklists, and write application emails—wasting time and risking missed deadlines.

## Solution
CampusFlow AI is an autonomous notice-to-action agent platform that converts raw placement notices into verified decisions, tracked applications, checklists, calendar events, reports, and approval-gated email drafts.

## Key Innovations
- **7-Stage Autonomous Loop**: `OBSERVE → ANALYZE → PLAN → VALIDATE → EXECUTE → VERIFY → REMEMBER` with persisted step state, pause/resume/retry/cancel, and automatic recovery of interrupted runs on server restart.
- **Centralized SafetyCheckpoint (`safety.py`)**: Every document and tool call passes through prompt-injection filtering, secret redaction, user isolation, workspace path containment, tool allowlisting, and human-approval gating for external actions.
- **Zero-Hallucination Extraction**: Every extracted field cites its exact source line; missing fields remain `unknown`, and conflicting values are explicitly flagged.
- **Persistent Memory & Feedback Learning**: User feedback automatically creates learned rules (e.g., concise email style, portfolio URL) that adapt future agent drafts and recommendations.
- **8-Page Enterprise SaaS Dashboard**: Dashboard, Agent Workspace, Application Tracker, Workflow Manager, Approval Center, Memory Center, Audit Center (with Workflow Replay), and Analytics (with Before-vs-After comparison).

## Verification
- **12/12 automated tests passing** (`pytest -v`) covering end-to-end execution, safety redaction, injection blocking, pause/resume, failure recovery, DOCX/PDF/TXT parsing, conflict detection, and feedback learning.
- **Live server verified** at `http://localhost:8000/`.
