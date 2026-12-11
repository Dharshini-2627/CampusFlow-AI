import json
import logging
import os
import sqlite3
from datetime import datetime
from pathlib import Path

from database.models import get_engine

logger = logging.getLogger("campusflow.db")

WS = Path(os.getenv("CF_WORKSPACE", "workspace")).resolve()


def get_ws() -> Path:
    return Path(os.getenv("CF_WORKSPACE", str(WS))).resolve()


def db() -> sqlite3.Connection:
    ws = get_ws()
    ws.mkdir(parents=True, exist_ok=True)
    get_engine()
    conn = sqlite3.connect(ws / "campusflow.db", timeout=15)
    conn.row_factory = sqlite3.Row
    return conn


def q(sql: str, *args):
    conn = db()
    try:
        with conn:
            cur = conn.execute(sql, args)
            return [dict(r) for r in cur.fetchall()] if cur.description else cur.rowcount
    except sqlite3.Error as exc:
        logger.error("Database query failed: %s | sql=%s", exc, sql)
        raise
    finally:
        conn.close()


def now() -> str:
    return datetime.now().isoformat(timespec="seconds")


def log(
    user: str,
    wf: str,
    agent: str,
    tool: str,
    status: str,
    detail: object = "",
    execution_id: str = "",
    action_name: str = "",
    permission_decision: str = "allowed",
) -> None:
    try:
        serialized = json.dumps(detail, default=str)[:4000]
    except Exception:
        serialized = str(detail)[:4000]
    q(
        """INSERT INTO audit(user,wf,execution_id,ts,agent,action_name,tool,permission_decision,status,detail)
           VALUES(?,?,?,?,?,?,?,?,?,?)""",
        user,
        wf,
        execution_id,
        now(),
        agent,
        action_name or tool,
        tool,
        permission_decision,
        status,
        serialized,
    )
