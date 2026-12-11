# Safety and Security Architecture — CampusFlow AI

All untrusted inputs, file paths, and tool calls pass through the centralized `SafetyCheckpoint` in `safety.py`.

## Controls Implemented

1. **Prompt Injection Detection (`sanitize_document`)**:
   - Scans every line of uploaded notices against `INJECTION_PATTERNS` (instruction override, system/developer prompt references, jailbreaks, approval bypasses, secret exfiltration, HTML/script tags, arbitrary shell execution).
   - Strips matching lines before extraction and logs them to `audit` with `status='rejected'`.
2. **Untrusted Document Handling**:
   - Document text is treated strictly as data; it cannot select tools, modify plans, or approve actions.
   - Extracted values without a supporting source line default to `unknown`.
3. **Tool Permission Validation (`validate_tool_permission`)**:
   - Only tools in `ALLOWED_TOOLS` (`tracker`, `checklist`, `calendar`, `draft`, `report`, `task_manager`, `memory_manager`) can run autonomously.
   - External actions (`send_email`) raise `SafetyError` if invoked directly without human approval.
4. **Human Approval Gate (`decide`)**:
   - Outbound emails are saved only as `draft.txt` and queued in `approvals` (`status='pending'`).
   - Only an explicit `POST /api/approvals/{aid}?approve=true` by the owning user writes `outbox.eml` locally (never transmitted over SMTP).
5. **Restricted File Access (`validate_workspace_path`)**:
   - Enforces path containment inside `workspace/files/<user>/<wf>`. Path traversal (`..`, `/`, `\`) raises `PermissionError`.
6. **Sensitive Information Protection (`redact_sensitive`)**:
   - Masks Gemini/OpenAI-style keys, bearer tokens, and `password`/`secret`/`token` assignments before logging.
7. **User Isolation (`validate_user`)**:
   - Every workflow, application, memory, approval, and audit query scopes strictly by `X-User` (`[a-zA-Z0-9_]{1,30}`).
8. **CSV Formula Injection Protection**:
   - Cells starting with `=`, `+`, `-`, or `@` in `applications.csv` are prefixed with `'`.
