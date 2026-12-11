import hashlib
import io
from pathlib import Path

import docx
import fitz

from safety import SafetyCheckpoint

MAX_FILE_BYTES = 5_000_000
SUPPORTED_EXTENSIONS = {"pdf", "docx", "txt"}


def compute_sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def extract_text_from_bytes(filename: str, data: bytes) -> tuple[str, str]:
    if not filename or "." not in filename:
        raise ValueError("Missing file extension. Use PDF, DOCX or TXT")
    ext = filename.lower().rsplit(".", 1)[-1]
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError("Use PDF, DOCX or TXT")
    if ext == "pdf":
        with fitz.open(stream=data, filetype="pdf") as doc:
            text = "\n".join(page.get_text() for page in doc)
        return text, ext
    if ext == "docx":
        text = "\n".join(p.text for p in docx.Document(io.BytesIO(data)).paragraphs)
        return text, ext
    return data.decode("utf-8", "replace"), ext


def save_document_file(user: str, doc_id: str, filename: str, data: bytes) -> Path:
    SafetyCheckpoint.validate_user(user)
    safe_name = Path(filename).name.replace("..", "_")
    ws = SafetyCheckpoint.validate_workspace_path(user, "_documents")
    target = (ws / f"{doc_id}_{safe_name}").resolve()
    if not target.is_relative_to(ws):
        raise PermissionError("Document path escapes workspace")
    target.write_bytes(data)
    return target
