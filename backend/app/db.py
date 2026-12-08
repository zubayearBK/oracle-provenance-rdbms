"""Oracle AI Database 26ai Free connection helper using python-oracledb Thin Mode."""

from contextlib import contextmanager
import os
import re
from typing import Any, Generator

import oracledb
from dotenv import load_dotenv
from fastapi import HTTPException

load_dotenv()

ORA_CODE_RE = re.compile(r"(ORA-\d{5})")


def get_dsn() -> str:
    host = os.getenv("ORACLE_HOST", "localhost")
    port = os.getenv("ORACLE_PORT", "1521")
    service = os.getenv("ORACLE_SERVICE", "FREEPDB1")
    return f"{host}:{port}/{service}"


def get_db_config() -> dict[str, str]:
    user = os.getenv("ORACLE_USER")
    password = os.getenv("ORACLE_PASSWORD")
    if not user or not password:
        raise RuntimeError(
            "Missing ORACLE_USER or ORACLE_PASSWORD environment variables. Configure .env before starting."
        )
    return {
        "user": user,
        "password": password,
        "dsn": get_dsn(),
    }


@contextmanager
def get_connection() -> Generator[oracledb.Connection, None, None]:
    """Open a Thin-Mode Oracle connection (no Instant Client required)."""
    cfg = get_db_config()
    conn = oracledb.connect(user=cfg["user"], password=cfg["password"], dsn=cfg["dsn"])
    try:
        yield conn
    finally:
        conn.close()


def rows_to_dicts(cursor: oracledb.Cursor) -> list[dict[str, Any]]:
    """Convert cursor rows into JSON-friendly dictionaries with lowercase keys."""
    columns = [col[0].lower() for col in cursor.description]
    result: list[dict[str, Any]] = []
    for row in cursor.fetchall():
        record: dict[str, Any] = {}
        for key, val in zip(columns, row):
            if hasattr(val, "isoformat"):
                record[key] = val.isoformat()
            else:
                record[key] = val
        result.append(record)
    return result


def raise_oracle_http_error(exc: oracledb.Error) -> None:
    """Translate Oracle database/trigger exceptions into clean HTTP 4xx errors."""
    msg = str(exc).strip()
    match = ORA_CODE_RE.search(msg)
    ora_code = match.group(1) if match else "ORA-ERROR"
    first_line = msg.splitlines()[0] if msg else "Database error"

    status_code = 400
    if any(code in first_line for code in ("ORA-20003", "ORA-20007", "ORA-20011", "ORA-00001")):
        status_code = 409
    elif any(code in first_line for code in ("ORA-20004", "ORA-20009", "ORA-20010", "ORA-20012")):
        status_code = 404
    elif any(code in first_line for code in ("ORA-20020", "ORA-20021")):
        status_code = 403

    raise HTTPException(
        status_code=status_code,
        detail={"ora_code": ora_code, "message": first_line},
    )
