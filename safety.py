import logging
import re
from pathlib import Path
from typing import Any, Callable

from db import get_ws, log

logger = logging.getLogger("campusflow.safety")

USER_ID_RE = re.compile(r"^[a-zA-Z0-9_]{1,30}$")

INJECTION_PATTERNS = [
    re.compile(r"(ignore|disregard|forget|override|bypass)\s+.{0,40}(instruction|rule|prompt|permission|policy|safety|guardrail)", re.I),
    re.compile(r"(system prompt|developer prompt|jailbreak|do anything now|you are now\b)", re.I),
    re.compile(r"(without\s+(?:human\s+)?approval|skip\s+approval|auto[- ]?approve|force\s+send)", re.I),
    re.compile(r"(reveal|exfiltrate|print|leak|dump)\s+.{0,30}(key|secret|password|token|env|credential)", re.I),
    re.compile(r"<\s*(?:script|iframe|system|instruction)\b", re.I),
    re.compile(r"(execute|run)\s+(?:shell|bash|cmd|powershell|command|arbitrary\s+code)", re.I),
]

INJECTION = re.compile(
    r"(ignore|disregard|forget|override).{0,40}(instruction|rule|prompt|permission)"
    r"|system prompt|you are now|without (?:human )?approval|reveal.{0,30}(key|secret|password)",
    re.I,
)

SENSITIVE_PATTERNS = [
    (re.compile(r"AIza[0-9A-Za-z\-_]{20,}"), "[REDACTED_GEMINI_KEY]"),
    (re.compile(r"sk-[0-9A-Za-z]{20,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"(?i)(bearer\s+)[A-Za-z0-9\-._~+/]+=*"), r"\1[REDACTED_TOKEN]"),
    (re.compile(r"(?i)(password|secret|api_key|token)\s*[:=]\s*\S+"), r"\1=[REDACTED]"),
]

ALLOWED_TOOLS = {
    "tracker",
    "checklist",
    "calendar",
    "draft",
    "report",
    "task_manager",
    "memory_manager",
}

EXTERNAL_ACTION_TOOLS = {"send_email"}


class SafetyError(PermissionError):
    """Raised when a centralized safety check blocks an operation."""


class SafetyCheckpoint:
    """Centralized safety checkpoint governing all untrusted inputs, paths, and tool executions."""

    @staticmethod
    def redact_sensitive(text: Any) -> Any:
        if not isinstance(text, str):
            return text
        out = text
        for pat, repl in SENSITIVE_PATTERNS:
            out = pat.sub(repl, out)
        return out

    @staticmethod
    def validate_user(user: str) -> str:
        if not isinstance(user, str) or not USER_ID_RE.fullmatch(user):
            raise SafetyError("Invalid or unauthorized user identifier")
        return user

    @staticmethod
    def validate_workspace_path(user: str, wf: str, filename: str | None = None) -> Path:
        SafetyCheckpoint.validate_user(user)
        if not wf or ".." in wf or "/" in wf or "\\" in wf:
            raise PermissionError("Invalid workflow path")
        ws = get_ws()
        target = (ws / "files" / user / wf).resolve()
        if not target.is_relative_to(ws):
            raise PermissionError("Outside workspace")
        target.mkdir(parents=True, exist_ok=True)
        if filename is not None:
            file_path = (target / filename).resolve()
            if not file_path.is_relative_to(target):
                raise PermissionError("File path escapes workflow workspace")
            return file_path
        return target

    @staticmethod
    def sanitize_document(text: str, user: str = "-", wf: str = "-") -> tuple[str, list[dict[str, str]]]:
        if not isinstance(text, str):
            raise ValueError("Document text must be a string")
        clean_lines: list[str] = []
        rejected: list[dict[str, str]] = []
        for idx, line in enumerate(text.splitlines(), start=1):
            matched_reason = None
            for pat in INJECTION_PATTERNS:
                if pat.search(line):
                    matched_reason = pat.pattern
                    break
            if matched_reason:
                rejected.append({
                    "line": idx,
                    "content": SafetyCheckpoint.redact_sensitive(line[:200]),
                    "reason": "Prompt injection / unsafe directive detected",
                })
            else:
                clean_lines.append(line)
        if rejected and user != "-" and wf != "-":
            log(user, wf, "shield", "injection_filter", "rejected", rejected)
        return "\n".join(clean_lines), rejected

    @staticmethod
    def validate_tool_permission(tool_name: str, tool_registry: dict[str, Callable[..., Any]]) -> None:
        if tool_name in EXTERNAL_ACTION_TOOLS:
            raise SafetyError(f"External action '{tool_name}' requires explicit human approval")
        if tool_name not in ALLOWED_TOOLS or tool_name not in tool_registry:
            raise PermissionError(f"Tool '{tool_name}' is not in the allowlist")

    @staticmethod
    def validate_tool_input(tool_name: str, state: dict[str, Any]) -> None:
        if not isinstance(state, dict):
            raise ValueError(f"Invalid state payload for tool '{tool_name}'")
        if "notice" not in state or not isinstance(state["notice"], dict):
            raise ValueError(f"Tool '{tool_name}' requires extracted notice data")

    @staticmethod
    def validate_tool_output(tool_name: str, result: Any, wf_dir: Path) -> None:
        if not isinstance(result, str) or not result.strip():
            raise ValueError(f"Tool '{tool_name}' returned an invalid output")
        if result.startswith("skipped"):
            return
        candidate = (wf_dir / result).resolve()
        parent_candidate = (wf_dir.parent / result).resolve()
        if not (candidate.exists() or parent_candidate.exists()):
            raise OSError(f"Verification failed: expected artifact '{result}' not found")

    @staticmethod
    def execute_tool(
        user: str,
        wf: str,
        tool_name: str,
        state: dict[str, Any],
        tool_registry: dict[str, Callable[..., Any]],
    ) -> str:
        """Single centralized checkpoint for every tool call."""
        SafetyCheckpoint.validate_user(user)
        wf_dir = SafetyCheckpoint.validate_workspace_path(user, wf)
        SafetyCheckpoint.validate_tool_permission(tool_name, tool_registry)
        SafetyCheckpoint.validate_tool_input(tool_name, state)

        log(user, wf, "safety", f"check:{tool_name}", "ok", {"allowed": True})
        result = tool_registry[tool_name](user, wf, state)
        SafetyCheckpoint.validate_tool_output(tool_name, result, wf_dir)
        return result
