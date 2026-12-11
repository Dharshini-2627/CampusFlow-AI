import os
import sqlite3
from pathlib import Path

from sqlalchemy import Column, ForeignKey, Integer, String, Text, create_engine, text
from sqlalchemy.orm import declarative_base, relationship, sessionmaker

Base = declarative_base()


def get_ws() -> Path:
    return Path(os.getenv("CF_WORKSPACE", "workspace")).resolve()


class ProfileModel(Base):
    __tablename__ = "profiles"
    user = Column(String(30), primary_key=True)
    data = Column(Text, nullable=False, default="{}")


class DocumentModel(Base):
    __tablename__ = "documents"
    id = Column(String(32), primary_key=True)
    user = Column(String(30), index=True, nullable=False)
    filename = Column(String(255), nullable=False)
    file_type = Column(String(16), nullable=False)
    file_size = Column(Integer, nullable=False, default=0)
    sha256 = Column(String(64), index=True, nullable=False)
    category = Column(String(64), default="placement_notice")
    status = Column(String(32), default="uploaded")
    stored_path = Column(Text, default="")
    extracted_text = Column(Text, default="")
    extracted_json = Column(Text, default="{}")
    ai_analysis = Column(Text, default="{}")
    error_detail = Column(Text, default="")
    wf_id = Column(String(32), ForeignKey("workflows.id", ondelete="SET NULL"), nullable=True)
    created = Column(String(32), nullable=False)
    updated = Column(String(32), nullable=False)


class WorkflowModel(Base):
    __tablename__ = "workflows"
    id = Column(String(32), primary_key=True)
    user = Column(String(30), index=True, nullable=False)
    status = Column(String(32), index=True, nullable=False)
    step = Column(Integer, default=0)
    state = Column(Text, nullable=False, default="{}")
    pause = Column(Integer, default=0)
    created = Column(String(32), nullable=False)

    tasks = relationship("TaskModel", back_populates="workflow", cascade="all, delete-orphan")
    approvals = relationship("ApprovalModel", back_populates="workflow", cascade="all, delete-orphan")


class ApplicationModel(Base):
    __tablename__ = "applications"
    id = Column(String(32), primary_key=True)
    user = Column(String(30), index=True, nullable=False)
    wf = Column(String(32), ForeignKey("workflows.id", ondelete="SET NULL"), nullable=True)
    company = Column(String(255), nullable=False)
    role = Column(String(255), nullable=False)
    eligibility = Column(String(64), default="Eligibility Pending")
    deadline = Column(String(32), default="unknown")
    salary = Column(String(128), default="unknown")
    skills = Column(Text, default="")
    priority = Column(String(32), default="normal")
    status = Column(String(64), default="Discovered")
    progress = Column(Integer, default=0)
    notes = Column(Text, default="")
    apply_link = Column(Text, default="")
    contact_email = Column(String(255), default="")
    updated = Column(String(32), nullable=False)


class TaskModel(Base):
    __tablename__ = "tasks"
    id = Column(String(64), primary_key=True)
    user = Column(String(30), index=True, nullable=False)
    wf = Column(String(32), ForeignKey("workflows.id", ondelete="CASCADE"), nullable=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, default="")
    tool = Column(String(64), default="manual")
    priority = Column(String(32), default="Medium")
    deadline = Column(String(32), default="")
    status = Column(String(32), default="pending")
    result = Column(Text, default="")
    created = Column(String(32), nullable=False)
    updated = Column(String(32), nullable=False)

    workflow = relationship("WorkflowModel", back_populates="tasks")


class ApprovalModel(Base):
    __tablename__ = "approvals"
    id = Column(String(32), primary_key=True)
    user = Column(String(30), index=True, nullable=False)
    wf = Column(String(32), ForeignKey("workflows.id", ondelete="CASCADE"), nullable=False)
    action_name = Column(String(128), default="send_email")
    requesting_agent = Column(String(64), default="ExecutionAgent")
    reason = Column(Text, default="External communication requires human approval")
    risk_level = Column(String(32), default="high")
    payload = Column(Text, nullable=False)
    status = Column(String(32), default="pending")
    created = Column(String(32), nullable=False)

    workflow = relationship("WorkflowModel", back_populates="approvals")


class MemoryModel(Base):
    __tablename__ = "memories"
    id = Column(String(32), primary_key=True)
    user = Column(String(30), index=True, nullable=False)
    kind = Column(String(64), nullable=False)
    key = Column(String(128), nullable=False)
    value = Column(Text, nullable=False)
    source_wf = Column(String(32), default="-")
    created = Column(String(32), nullable=False)
    updated = Column(String(32), nullable=False)


class FeedbackModel(Base):
    __tablename__ = "feedback"
    id = Column(String(32), primary_key=True)
    user = Column(String(30), index=True, nullable=False)
    wf = Column(String(32), default="-")
    rating = Column(Integer, default=5)
    category = Column(String(64), default="helpful")
    comment = Column(Text, nullable=False)
    learned_rule = Column(Text, default="")
    created = Column(String(32), nullable=False)


class AuditLogModel(Base):
    __tablename__ = "audit"
    id = Column(Integer, primary_key=True, autoincrement=True)
    user = Column(String(30), index=True, nullable=False)
    wf = Column(String(32), index=True, nullable=False)
    execution_id = Column(String(32), default="")
    ts = Column(String(32), nullable=False)
    agent = Column(String(64), nullable=False)
    action_name = Column(String(64), default="")
    tool = Column(String(64), nullable=False)
    permission_decision = Column(String(32), default="allowed")
    status = Column(String(32), nullable=False)
    detail = Column(Text, default="")


_ENGINES: dict[str, object] = {}


def get_engine():
    ws = get_ws()
    ws.mkdir(parents=True, exist_ok=True)
    db_path = str((ws / "campusflow.db").resolve())
    if db_path not in _ENGINES:
        eng = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False, "timeout": 15})
        _ENGINES[db_path] = eng
        init_db(eng, db_path)
    return _ENGINES[db_path]


def _safe_add_columns(db_path: str, table: str, cols: dict[str, str]) -> None:
    conn = sqlite3.connect(db_path, timeout=15)
    try:
        existing = {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
        for col, col_def in cols.items():
            if col not in existing:
                conn.execute(f"ALTER TABLE {table} ADD COLUMN {col} {col_def}")
        conn.commit()
    finally:
        conn.close()


def init_db(engine, db_path: str) -> None:
    Base.metadata.create_all(bind=engine)
    # Safe additive migrations for existing tables so old records stay intact
    _safe_add_columns(db_path, "applications", {
        "notes": "TEXT DEFAULT ''",
        "apply_link": "TEXT DEFAULT ''",
        "contact_email": "TEXT DEFAULT ''",
    })
    _safe_add_columns(db_path, "tasks", {
        "description": "TEXT DEFAULT ''",
        "priority": "TEXT DEFAULT 'Medium'",
        "deadline": "TEXT DEFAULT ''",
    })
    _safe_add_columns(db_path, "approvals", {
        "action_name": "TEXT DEFAULT 'send_email'",
        "requesting_agent": "TEXT DEFAULT 'ExecutionAgent'",
        "reason": "TEXT DEFAULT 'External communication requires human approval'",
        "risk_level": "TEXT DEFAULT 'high'",
    })
    _safe_add_columns(db_path, "audit", {
        "execution_id": "TEXT DEFAULT ''",
        "action_name": "TEXT DEFAULT ''",
        "permission_decision": "TEXT DEFAULT 'allowed'",
    })
    with engine.connect() as conn:
        conn.execute(text("PRAGMA journal_mode=WAL"))
        conn.commit()


def get_session():
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=get_engine())
    return SessionLocal()
