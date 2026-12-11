import json
import logging
import os
import sqlite3
from datetime import datetime
from pathlib import Path

logger = logging.getLogger("campusflow.db")

WS = Path(os.getenv("CF_WORKSPACE", "workspace")).resolve()


def get_ws() -> Path:
    return Path(os.getenv("CF_WORKSPACE", str(WS))).resolve()


def db() -> sqlite3.Connection:
    ws = get_ws()
    ws.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(ws / "campusflow.db", timeout=15)
    conn.row_factory = sqlite3.Row
    conn.executescript("""
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS profiles(
        user TEXT PRIMARY KEY,
        data TEXT
    );
    CREATE TABLE IF NOT EXISTS workflows(
        id TEXT PRIMARY KEY,
        user TEXT,
        status TEXT,
        step INT,
        state TEXT,
        pause INT DEFAULT 0,
        created TEXT
    );
    CREATE TABLE IF NOT EXISTS approvals(
        id TEXT PRIMARY KEY,
        user TEXT,
        wf TEXT,
        payload TEXT,
        status TEXT,
        created TEXT
    );
    CREATE TABLE IF NOT EXISTS audit(
        id INTEGER PRIMARY KEY,
        user TEXT,
        wf TEXT,
        ts TEXT,
        agent TEXT,
        tool TEXT,
        status TEXT,
        detail TEXT
    );
    CREATE TABLE IF NOT EXISTS applications(
        id TEXT PRIMARY KEY,
        user TEXT,
        wf TEXT,
        company TEXT,
        role TEXT,
        eligibility TEXT,
        deadline TEXT,
        salary TEXT,
        skills TEXT,
        priority TEXT,
        status TEXT,
        progress INT DEFAULT 0,
        updated TEXT
    );
    CREATE TABLE IF NOT EXISTS tasks(
        id TEXT PRIMARY KEY,
        user TEXT,
        wf TEXT,
        title TEXT,
        tool TEXT,
        status TEXT,
        result TEXT,
        created TEXT,
        updated TEXT
    );
    CREATE TABLE IF NOT EXISTS memories(
        id TEXT PRIMARY KEY,
        user TEXT,
        kind TEXT,
        key TEXT,
        value TEXT,
        source_wf TEXT,
        created TEXT,
        updated TEXT
    );
    CREATE TABLE IF NOT EXISTS feedback(
        id TEXT PRIMARY KEY,
        user TEXT,
        wf TEXT,
        rating INT,
        category TEXT,
        comment TEXT,
        learned_rule TEXT,
        created TEXT
    );
    """)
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


def log(user: str, wf: str, agent: str, tool: str, status: str, detail: object = "") -> None:
    try:
        serialized = json.dumps(detail, default=str)[:4000]
    except Exception:
        serialized = str(detail)[:4000]
    q(
        "INSERT INTO audit(user,wf,ts,agent,tool,status,detail) VALUES(?,?,?,?,?,?,?)",
        user,
        wf,
        now(),
        agent,
        tool,
        status,
        serialized,
    )
