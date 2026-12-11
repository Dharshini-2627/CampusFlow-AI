from dataclasses import dataclass
from typing import Any, Callable

from tools import (
    TOOLS as CORE_TOOLS,
    calendar_tool,
    checklist_tool,
    draft_tool,
    get_user_memories,
    report_tool,
    tracker_tool,
    upsert_memory,
)
from db import log, now, q


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    input_schema: dict[str, str]
    output_schema: dict[str, str]
    permission_requirements: list[str]
    handler: Callable[..., Any]


def _classify_doc(text: str) -> str:
    low = (text or "").lower()
    if "intern" in low or "stipend" in low:
        return "internship_notice"
    if "placement" in low or "ctc" in low or "package" in low or "company:" in low:
        return "placement_notice"
    if "exam" in low or "timetable" in low:
        return "exam_circular"
    if "scholarship" in low:
        return "scholarship_notice"
    return "general_circular"


def _create_task_tool(u: str, wf: str, title: str, priority: str = "Medium", deadline: str = "", tool: str = "manual") -> str:
    import uuid
    tid = uuid.uuid4().hex[:10]
    ts = now()
    q(
        """INSERT INTO tasks(id,user,wf,title,description,tool,priority,deadline,status,result,created,updated)
           VALUES(?,?,?,?,?,?,?,?,?,?,?,?)""",
        tid, u, wf, title, "", tool, priority, deadline, "pending", "", ts, ts
    )
    return tid


def _update_task_tool(u: str, tid: str, status: str) -> bool:
    changed = q("UPDATE tasks SET status=?, updated=? WHERE id=? AND user=?", status, now(), tid, u)
    return bool(changed)


def _update_application_tool(u: str, aid: str, status: str, progress: int = 50) -> bool:
    changed = q("UPDATE applications SET status=?, progress=?, updated=? WHERE id=? AND user=?", status, progress, now(), aid, u)
    return bool(changed)


TOOL_REGISTRY: dict[str, ToolSpec] = {
    "pdf_reader": ToolSpec(
        name="pdf_reader",
        description="Extracts text content from PDF documents using PyMuPDF.",
        input_schema={"filename": "str", "data": "bytes"},
        output_schema={"text": "str"},
        permission_requirements=["read:document"],
        handler=lambda filename, data: __import__("document_processing").extract_text_from_bytes(filename, data)[0],
    ),
    "docx_reader": ToolSpec(
        name="docx_reader",
        description="Extracts text content from DOCX documents using python-docx.",
        input_schema={"filename": "str", "data": "bytes"},
        output_schema={"text": "str"},
        permission_requirements=["read:document"],
        handler=lambda filename, data: __import__("document_processing").extract_text_from_bytes(filename, data)[0],
    ),
    "txt_reader": ToolSpec(
        name="txt_reader",
        description="Extracts UTF-8 text from TXT notices.",
        input_schema={"filename": "str", "data": "bytes"},
        output_schema={"text": "str"},
        permission_requirements=["read:document"],
        handler=lambda filename, data: __import__("document_processing").extract_text_from_bytes(filename, data)[0],
    ),
    "document_classifier": ToolSpec(
        name="document_classifier",
        description="Classifies notices into placement, internship, exam, scholarship, or general circular.",
        input_schema={"text": "str"},
        output_schema={"category": "str"},
        permission_requirements=["analyze:document"],
        handler=_classify_doc,
    ),
    "information_extractor": ToolSpec(
        name="information_extractor",
        description="Extracts structured placement fields with source-line evidence and conflict detection.",
        input_schema={"text": "str"},
        output_schema={"fields": "dict"},
        permission_requirements=["analyze:document"],
        handler=lambda text: __import__("agent").extract(text),
    ),
    "eligibility_checker": ToolSpec(
        name="eligibility_checker",
        description="Compares student profile against notice criteria without guessing unknowns.",
        input_schema={"notice": "dict", "profile": "dict"},
        output_schema={"decision": "dict"},
        permission_requirements=["read:profile"],
        handler=lambda notice, profile, text="", prefs=None: __import__("agent").eligibility(notice, profile, text, prefs),
    ),
    "application_creator": ToolSpec(
        name="application_creator",
        description="Creates or updates an application tracker record and applications.csv.",
        input_schema={"user": "str", "wf": "str", "state": "dict"},
        output_schema={"filename": "str"},
        permission_requirements=["write:workspace", "write:applications"],
        handler=tracker_tool,
    ),
    "application_updater": ToolSpec(
        name="application_updater",
        description="Updates an existing application status and progress in the database.",
        input_schema={"user": "str", "aid": "str", "status": "str", "progress": "int"},
        output_schema={"updated": "bool"},
        permission_requirements=["write:applications"],
        handler=_update_application_tool,
    ),
    "task_creator": ToolSpec(
        name="task_creator",
        description="Creates a trackable task in the database.",
        input_schema={"user": "str", "wf": "str", "title": "str", "priority": "str"},
        output_schema={"task_id": "str"},
        permission_requirements=["write:tasks"],
        handler=_create_task_tool,
    ),
    "task_updater": ToolSpec(
        name="task_updater",
        description="Updates a task status in the database.",
        input_schema={"user": "str", "task_id": "str", "status": "str"},
        output_schema={"updated": "bool"},
        permission_requirements=["write:tasks"],
        handler=_update_task_tool,
    ),
    "calendar_generator": ToolSpec(
        name="calendar_generator",
        description="Generates an RFC-5545 .ics calendar deadline event with 24h reminder.",
        input_schema={"user": "str", "wf": "str", "state": "dict"},
        output_schema={"filename": "str"},
        permission_requirements=["write:workspace"],
        handler=calendar_tool,
    ),
    "email_draft_generator": ToolSpec(
        name="email_draft_generator",
        description="Generates an email draft and queues it for human approval (never auto-sends).",
        input_schema={"user": "str", "wf": "str", "state": "dict"},
        output_schema={"filename": "str"},
        permission_requirements=["write:workspace", "human_approval:send_email"],
        handler=draft_tool,
    ),
    "csv_report_generator": ToolSpec(
        name="csv_report_generator",
        description="Generates structured execution report (report.md) and checklist (checklist.md).",
        input_schema={"user": "str", "wf": "str", "state": "dict"},
        output_schema={"filename": "str"},
        permission_requirements=["write:workspace"],
        handler=report_tool,
    ),
    "memory_manager": ToolSpec(
        name="memory_manager",
        description="Reads and writes user-scoped persistent memories and learned rules.",
        input_schema={"user": "str", "kind": "str", "key": "str", "value": "str"},
        output_schema={"memory_id": "str"},
        permission_requirements=["read:memory", "write:memory"],
        handler=upsert_memory,
    ),
    "audit_logger": ToolSpec(
        name="audit_logger",
        description="Appends immutable execution audit records to SQLite.",
        input_schema={"user": "str", "wf": "str", "agent": "str", "tool": "str", "status": "str"},
        output_schema={"logged": "None"},
        permission_requirements=["write:audit"],
        handler=log,
    ),
}


def list_tool_specs() -> list[dict[str, Any]]:
    return [
        {
            "name": spec.name,
            "description": spec.description,
            "input_schema": spec.input_schema,
            "output_schema": spec.output_schema,
            "permission_requirements": spec.permission_requirements,
        }
        for spec in TOOL_REGISTRY.values()
    ]
