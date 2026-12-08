"""FastAPI backend for the CSE464 Provenance-Enabled RDBMS on Oracle 26ai."""

from datetime import datetime, time
from typing import Any, Optional

import oracledb
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from .db import get_connection, get_dsn, raise_oracle_http_error, rows_to_dicts
from .queries import PROVENANCE_QUERIES
from .schemas import (
    BookingCreate,
    StudentCreate,
    WorkshopCancelRequest,
    WorkshopCreate,
    WorkshopTitleUpdate,
)

app = FastAPI(
    title="CSE464 Provenance-Enabled RDBMS API",
    description="Oracle AI Database 26ai Thin-Mode provenance and causal lineage inspector.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _parse_date_filter(raw: Optional[str], end_of_day: bool = False) -> Optional[datetime]:
    if not raw:
        return None
    cleaned = raw.strip()
    try:
        if len(cleaned) == 10:
            parsed_date = datetime.strptime(cleaned, "%Y-%m-%d").date()
            return datetime.combine(parsed_date, time.max if end_of_day else time.min)
        return datetime.fromisoformat(cleaned.replace("Z", "+00:00")).replace(tzinfo=None)
    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail={"ora_code": "INPUT-400", "message": f"Invalid date format: {raw}. Use YYYY-MM-DD or ISO-8601."},
        ) from exc


@app.get("/api/health")
def health_check() -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT SYS_CONTEXT('USERENV','SESSION_USER'), SYS_CONTEXT('USERENV','CON_NAME') FROM dual"
                )
                row = cur.fetchone()
                return {
                    "status": "ok",
                    "dsn": get_dsn(),
                    "session_user": row[0],
                    "container": row[1],
                    "oracledb_thin": conn.thin,
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/state")
def get_live_state() -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT student_id, student_name FROM students ORDER BY student_id")
                students = rows_to_dicts(cur)

                cur.execute(
                    """
                    SELECT w.workshop_id,
                           w.title,
                           w.status,
                           w.reason,
                           COUNT(CASE WHEN b.status = 'BOOKED' THEN 1 END)    AS booked_count,
                           COUNT(CASE WHEN b.status = 'CANCELLED' THEN 1 END) AS cancelled_count,
                           COUNT(CASE WHEN b.status = 'WITHDRAWN' THEN 1 END) AS withdrawn_count
                    FROM workshops w
                    LEFT JOIN bookings b ON b.workshop_id = w.workshop_id
                    GROUP BY w.workshop_id, w.title, w.status, w.reason
                    ORDER BY w.workshop_id
                    """
                )
                workshops = rows_to_dicts(cur)

                cur.execute(
                    """
                    SELECT b.workshop_id,
                           w.title       AS workshop_title,
                           w.status      AS workshop_status,
                           b.student_id,
                           s.student_name,
                           b.status,
                           b.cause_id,
                           wa.new_reason AS causal_reason,
                           wa.changed_by AS causal_actor,
                           TO_CHAR(wa.changed_at, 'YYYY-MM-DD HH24:MI:SS TZH:TZM') AS causal_changed_at
                    FROM bookings b
                    JOIN workshops w            ON w.workshop_id = b.workshop_id
                    JOIN students s             ON s.student_id  = b.student_id
                    LEFT JOIN workshop_audit wa ON wa.event_id   = b.cause_id
                    ORDER BY b.workshop_id, b.student_id
                    """
                )
                bookings = rows_to_dicts(cur)

                cur.execute("SELECT COUNT(*) FROM workshop_audit")
                wa_count = cur.fetchone()[0]
                cur.execute("SELECT COUNT(*) FROM booking_audit")
                ba_count = cur.fetchone()[0]

                return {
                    "students": students,
                    "workshops": workshops,
                    "bookings": bookings,
                    "counts": {
                        "students": len(students),
                        "workshops": len(workshops),
                        "bookings": len(bookings),
                        "workshop_audit": wa_count,
                        "booking_audit": ba_count,
                    },
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/students")
def list_students() -> list[dict[str, Any]]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT student_id, student_name FROM students ORDER BY student_id")
                return rows_to_dicts(cur)
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.post("/api/students", status_code=201)
def create_student(payload: StudentCreate) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO students (student_id, student_name) VALUES (:1, :2)",
                    [payload.student_id, payload.student_name.strip()],
                )
                conn.commit()
                return {"student_id": payload.student_id, "student_name": payload.student_name.strip()}
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/workshops")
def list_workshops() -> list[dict[str, Any]]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT workshop_id, title, status, reason FROM workshops ORDER BY workshop_id")
                return rows_to_dicts(cur)
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.post("/api/workshops", status_code=201)
def create_workshop(payload: WorkshopCreate) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO workshops (workshop_id, title) VALUES (:1, :2)",
                    [payload.workshop_id, payload.title.strip()],
                )
                conn.commit()
                return {"workshop_id": payload.workshop_id, "title": payload.title.strip(), "status": "OPEN"}
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.patch("/api/workshops/{workshop_id}/title")
def update_workshop_title(workshop_id: int, payload: WorkshopTitleUpdate) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "UPDATE workshops SET title = :1 WHERE workshop_id = :2",
                    [payload.title.strip(), workshop_id],
                )
                if cur.rowcount == 0:
                    raise HTTPException(
                        status_code=404,
                        detail={"ora_code": "NOT_FOUND", "message": f"Workshop {workshop_id} not found."},
                    )
                conn.commit()
                return {"workshop_id": workshop_id, "title": payload.title.strip()}
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.post("/api/workshops/{workshop_id}/cancel")
def cancel_workshop(workshop_id: int, payload: WorkshopCancelRequest) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.callproc("cancel_workshop", [workshop_id, payload.reason.strip()])
                conn.commit()
                cur.execute(
                    """
                    SELECT MAX(event_id)
                    FROM workshop_audit
                    WHERE workshop_id = :1 AND new_status = 'CANCELLED'
                    """,
                    [workshop_id],
                )
                cause_event_id = cur.fetchone()[0]
                return {
                    "workshop_id": workshop_id,
                    "status": "CANCELLED",
                    "reason": payload.reason.strip(),
                    "cause_event_id": cause_event_id,
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.delete("/api/workshops/{workshop_id}")
def delete_workshop(workshop_id: int) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("DELETE FROM workshops WHERE workshop_id = :1", [workshop_id])
                if cur.rowcount == 0:
                    raise HTTPException(
                        status_code=404,
                        detail={"ora_code": "NOT_FOUND", "message": f"Workshop {workshop_id} not found."},
                    )
                conn.commit()
                return {"deleted_workshop_id": workshop_id}
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/bookings")
def list_bookings() -> list[dict[str, Any]]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT b.workshop_id,
                           w.title AS workshop_title,
                           b.student_id,
                           s.student_name,
                           b.status,
                           b.cause_id
                    FROM bookings b
                    JOIN workshops w ON w.workshop_id = b.workshop_id
                    JOIN students s  ON s.student_id  = b.student_id
                    ORDER BY b.workshop_id, b.student_id
                    """
                )
                return rows_to_dicts(cur)
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.post("/api/bookings", status_code=201)
def create_booking(payload: BookingCreate) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.callproc("book_student", [payload.workshop_id, payload.student_id])
                conn.commit()
                return {
                    "workshop_id": payload.workshop_id,
                    "student_id": payload.student_id,
                    "status": "BOOKED",
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.post("/api/bookings/{workshop_id}/{student_id}/withdraw")
def withdraw_booking(workshop_id: int, student_id: int) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.callproc("withdraw_booking", [workshop_id, student_id])
                conn.commit()
                return {"workshop_id": workshop_id, "student_id": student_id, "status": "WITHDRAWN"}
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.delete("/api/bookings/{workshop_id}/{student_id}")
def delete_booking(workshop_id: int, student_id: int) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM bookings WHERE workshop_id = :1 AND student_id = :2",
                    [workshop_id, student_id],
                )
                if cur.rowcount == 0:
                    raise HTTPException(
                        status_code=404,
                        detail={
                            "ora_code": "NOT_FOUND",
                            "message": f"Booking ({workshop_id}, {student_id}) not found.",
                        },
                    )
                conn.commit()
                return {"deleted_workshop_id": workshop_id, "deleted_student_id": student_id}
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/audit")
def get_audit_logs(
    table: str = Query("ALL", pattern="^(ALL|WORKSHOPS|BOOKINGS)$"),
    user: Optional[str] = Query(None),
    action_type: Optional[str] = Query(None, pattern="^(INSERT|UPDATE|DELETE)$"),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    workshop_id: Optional[int] = Query(None),
    student_id: Optional[int] = Query(None),
) -> dict[str, Any]:
    dt_from = _parse_date_filter(date_from, end_of_day=False)
    dt_to = _parse_date_filter(date_to, end_of_day=True)

    def build_filters(include_student: bool, prefix: str = "") -> tuple[str, dict[str, Any]]:
        clauses: list[str] = ["1 = 1"]
        binds: dict[str, Any] = {}
        if user and user.strip():
            clauses.append(f"UPPER({prefix}changed_by) LIKE UPPER(:changed_by)")
            binds["changed_by"] = f"%{user.strip()}%"
        if action_type:
            clauses.append(f"{prefix}action_type = :action_type")
            binds["action_type"] = action_type
        if dt_from is not None:
            clauses.append(f"CAST({prefix}changed_at AS TIMESTAMP) >= :dt_from")
            binds["dt_from"] = dt_from
        if dt_to is not None:
            clauses.append(f"CAST({prefix}changed_at AS TIMESTAMP) <= :dt_to")
            binds["dt_to"] = dt_to
        if workshop_id is not None:
            clauses.append(f"{prefix}workshop_id = :workshop_id")
            binds["workshop_id"] = workshop_id
        if include_student and student_id is not None:
            clauses.append(f"{prefix}student_id = :student_id")
            binds["student_id"] = student_id
        return " AND ".join(clauses), binds

    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                workshop_events: list[dict[str, Any]] = []
                booking_events: list[dict[str, Any]] = []

                if table in ("ALL", "WORKSHOPS"):
                    where_sql, binds = build_filters(include_student=False, prefix="")
                    cur.execute(
                        f"""
                        SELECT event_id,
                               source_table,
                               workshop_id,
                               action_type,
                               old_title,
                               new_title,
                               old_status,
                               new_status,
                               old_reason,
                               new_reason,
                               changed_by,
                               TO_CHAR(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') AS changed_at
                        FROM workshop_audit
                        WHERE {where_sql}
                        ORDER BY event_id DESC
                        """,
                        binds,
                    )
                    workshop_events = rows_to_dicts(cur)

                if table in ("ALL", "BOOKINGS"):
                    where_sql, binds = build_filters(include_student=True, prefix="ba.")
                    cur.execute(
                        f"""
                        SELECT ba.event_id,
                               ba.source_table,
                               ba.workshop_id,
                               ba.student_id,
                               s.student_name,
                               ba.action_type,
                               ba.old_status,
                               ba.new_status,
                               ba.old_cause_id,
                               ba.new_cause_id,
                               wa.new_reason AS causal_reason,
                               ba.changed_by,
                               TO_CHAR(ba.changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') AS changed_at
                        FROM booking_audit ba
                        LEFT JOIN students s       ON s.student_id = ba.student_id
                        LEFT JOIN workshop_audit wa ON wa.event_id = ba.new_cause_id
                        WHERE {where_sql}
                        ORDER BY ba.event_id DESC
                        """,
                        binds,
                    )
                    booking_events = rows_to_dicts(cur)

                cur.execute(
                    """
                    SELECT DISTINCT changed_by FROM (
                        SELECT changed_by FROM workshop_audit
                        UNION
                        SELECT changed_by FROM booking_audit
                    ) ORDER BY changed_by
                    """
                )
                actors = [r[0] for r in cur.fetchall()]

                return {
                    "workshop_audit": workshop_events,
                    "booking_audit": booking_events,
                    "actors": actors,
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/provenance/queries")
def run_all_provenance_queries() -> list[dict[str, Any]]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                output: list[dict[str, Any]] = []
                for q in PROVENANCE_QUERIES:
                    cur.execute(q["sql"])
                    rows = rows_to_dicts(cur)
                    output.append(
                        {
                            "id": q["id"],
                            "code": q["code"],
                            "category": q["category"],
                            "title": q["title"],
                            "description": q["description"],
                            "sql": q["sql"],
                            "row_count": len(rows),
                            "rows": rows,
                        }
                    )
                return output
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/provenance/queries/{query_id}")
def run_single_provenance_query(query_id: str) -> dict[str, Any]:
    match = next((q for q in PROVENANCE_QUERIES if q["id"] == query_id), None)
    if not match:
        raise HTTPException(
            status_code=404,
            detail={"ora_code": "NOT_FOUND", "message": f"Provenance query '{query_id}' not found."},
        )
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(match["sql"])
                rows = rows_to_dicts(cur)
                return {**match, "row_count": len(rows), "rows": rows}
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/provenance/lineage/workshop/{workshop_id}")
def get_workshop_lineage(workshop_id: int) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT workshop_id, title, status, reason FROM workshops WHERE workshop_id = :1",
                    [workshop_id],
                )
                live_rows = rows_to_dicts(cur)

                cur.execute(
                    """
                    SELECT event_id, source_table, workshop_id, action_type,
                           old_title, new_title, old_status, new_status, old_reason, new_reason,
                           changed_by,
                           TO_CHAR(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') AS changed_at
                    FROM workshop_audit
                    WHERE workshop_id = :1
                    ORDER BY event_id ASC
                    """,
                    [workshop_id],
                )
                workshop_history = rows_to_dicts(cur)

                if not live_rows and not workshop_history:
                    raise HTTPException(
                        status_code=404,
                        detail={"ora_code": "NOT_FOUND", "message": f"No live or audit lineage found for workshop {workshop_id}."},
                    )

                cur.execute(
                    """
                    SELECT ba.event_id, ba.source_table, ba.workshop_id, ba.student_id,
                           s.student_name, ba.action_type, ba.old_status, ba.new_status,
                           ba.old_cause_id, ba.new_cause_id, ba.changed_by,
                           TO_CHAR(ba.changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') AS changed_at
                    FROM booking_audit ba
                    LEFT JOIN students s ON s.student_id = ba.student_id
                    WHERE ba.workshop_id = :1
                    ORDER BY ba.event_id ASC
                    """,
                    [workshop_id],
                )
                booking_history = rows_to_dicts(cur)

                cur.execute(
                    """
                    SELECT b.workshop_id, b.student_id, s.student_name, b.status, b.cause_id
                    FROM bookings b
                    JOIN students s ON s.student_id = b.student_id
                    WHERE b.workshop_id = :1
                    ORDER BY b.student_id ASC
                    """,
                    [workshop_id],
                )
                current_bookings = rows_to_dicts(cur)

                cancel_event = next(
                    (e for e in reversed(workshop_history) if e["new_status"] == "CANCELLED"),
                    None,
                )
                cascaded_events = (
                    [e for e in booking_history if e["new_cause_id"] == cancel_event["event_id"]]
                    if cancel_event
                    else []
                )
                untouched_bookings = [
                    b for b in current_bookings if b["status"] != "CANCELLED"
                ]

                return {
                    "workshop_id": workshop_id,
                    "is_deleted": len(live_rows) == 0,
                    "live_workshop": live_rows[0] if live_rows else None,
                    "workshop_history": workshop_history,
                    "cancel_event": cancel_event,
                    "cascaded_booking_events": cascaded_events,
                    "untouched_live_bookings": untouched_bookings,
                    "all_booking_events": booking_history,
                    "current_bookings": current_bookings,
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.get("/api/provenance/lineage/booking/{workshop_id}/{student_id}")
def get_booking_lineage(workshop_id: int, student_id: int) -> dict[str, Any]:
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT b.workshop_id, b.student_id, s.student_name, b.status, b.cause_id
                    FROM bookings b
                    JOIN students s ON s.student_id = b.student_id
                    WHERE b.workshop_id = :1 AND b.student_id = :2
                    """,
                    [workshop_id, student_id],
                )
                live_booking = rows_to_dicts(cur)

                cur.execute(
                    """
                    SELECT ba.event_id, ba.source_table, ba.workshop_id, ba.student_id,
                           s.student_name, ba.action_type, ba.old_status, ba.new_status,
                           ba.old_cause_id, ba.new_cause_id, ba.changed_by,
                           TO_CHAR(ba.changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') AS changed_at
                    FROM booking_audit ba
                    LEFT JOIN students s ON s.student_id = ba.student_id
                    WHERE ba.workshop_id = :1 AND ba.student_id = :2
                    ORDER BY ba.event_id ASC
                    """,
                    [workshop_id, student_id],
                )
                booking_history = rows_to_dicts(cur)

                if not live_booking and not booking_history:
                    raise HTTPException(
                        status_code=404,
                        detail={
                            "ora_code": "NOT_FOUND",
                            "message": f"No live or audit lineage found for booking ({workshop_id}, {student_id}).",
                        },
                    )

                cause_ids = [e["new_cause_id"] for e in booking_history if e["new_cause_id"] is not None]
                cause_event = None
                sibling_cascades: list[dict[str, Any]] = []
                if cause_ids:
                    cause_id = cause_ids[-1]
                    cur.execute(
                        """
                        SELECT event_id, source_table, workshop_id, action_type,
                               old_title, new_title, old_status, new_status, old_reason, new_reason,
                               changed_by,
                               TO_CHAR(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') AS changed_at
                        FROM workshop_audit
                        WHERE event_id = :1
                        """,
                        [cause_id],
                    )
                    cause_rows = rows_to_dicts(cur)
                    cause_event = cause_rows[0] if cause_rows else None

                    cur.execute(
                        """
                        SELECT ba.event_id, ba.workshop_id, ba.student_id, s.student_name,
                               ba.old_status, ba.new_status, ba.new_cause_id
                        FROM booking_audit ba
                        LEFT JOIN students s ON s.student_id = ba.student_id
                        WHERE ba.new_cause_id = :1
                        ORDER BY ba.student_id ASC
                        """,
                        [cause_id],
                    )
                    sibling_cascades = rows_to_dicts(cur)

                cur.execute(
                    """
                    SELECT event_id, action_type, old_title, new_title,
                           old_status, new_status, new_reason, changed_by,
                           TO_CHAR(changed_at, 'YYYY-MM-DD"T"HH24:MI:SS TZH:TZM') AS changed_at
                    FROM workshop_audit
                    WHERE workshop_id = :1
                    ORDER BY event_id ASC
                    """,
                    [workshop_id],
                )
                workshop_history = rows_to_dicts(cur)

                return {
                    "workshop_id": workshop_id,
                    "student_id": student_id,
                    "is_deleted": len(live_booking) == 0,
                    "live_booking": live_booking[0] if live_booking else None,
                    "booking_history": booking_history,
                    "cause_event": cause_event,
                    "sibling_cascades": sibling_cascades,
                    "workshop_history": workshop_history,
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.post("/api/demo/rollback-test")
def run_savepoint_rollback_test() -> dict[str, Any]:
    """Execute a live SAVEPOINT -> cancel_workshop -> ROLLBACK TO atomicity proof."""
    plsql = """
    DECLARE
        v_target_ws     NUMBER;
        v_pre_wa        NUMBER;
        v_pre_ba        NUMBER;
        v_pre_booked    NUMBER;
        v_mid_wa        NUMBER;
        v_mid_ba        NUMBER;
        v_mid_linked    NUMBER;
        v_post_wa       NUMBER;
        v_post_ba       NUMBER;
        v_post_open     NUMBER;
        v_post_booked   NUMBER;
    BEGIN
        SELECT MIN(w.workshop_id) INTO v_target_ws
        FROM workshops w
        WHERE w.status = 'OPEN'
          AND EXISTS (SELECT 1 FROM bookings b WHERE b.workshop_id = w.workshop_id AND b.status = 'BOOKED');

        IF v_target_ws IS NULL THEN
            RAISE_APPLICATION_ERROR(-20301, 'No OPEN workshop with active BOOKED rows available for rollback proof.');
        END IF;

        SELECT COUNT(*) INTO v_pre_wa FROM workshop_audit;
        SELECT COUNT(*) INTO v_pre_ba FROM booking_audit;
        SELECT COUNT(*) INTO v_pre_booked
        FROM bookings WHERE workshop_id = v_target_ws AND status = 'BOOKED' AND cause_id IS NULL;

        SAVEPOINT api_rollback_demo;
        cancel_workshop(v_target_ws, 'API Savepoint Atomicity Proof');

        SELECT COUNT(*) INTO v_mid_wa FROM workshop_audit;
        SELECT COUNT(*) INTO v_mid_ba FROM booking_audit;
        SELECT COUNT(*) INTO v_mid_linked
        FROM bookings b JOIN workshop_audit wa ON wa.event_id = b.cause_id
        WHERE b.workshop_id = v_target_ws AND b.status = 'CANCELLED'
          AND wa.new_reason = 'API Savepoint Atomicity Proof';

        ROLLBACK TO api_rollback_demo;

        SELECT COUNT(*) INTO v_post_wa FROM workshop_audit;
        SELECT COUNT(*) INTO v_post_ba FROM booking_audit;
        SELECT COUNT(*) INTO v_post_open FROM workshops WHERE workshop_id = v_target_ws AND status = 'OPEN' AND reason IS NULL;
        SELECT COUNT(*) INTO v_post_booked FROM bookings WHERE workshop_id = v_target_ws AND status = 'BOOKED' AND cause_id IS NULL;

        :out_ws := v_target_ws;
        :out_pre_wa := v_pre_wa;
        :out_pre_ba := v_pre_ba;
        :out_pre_booked := v_pre_booked;
        :out_mid_wa := v_mid_wa;
        :out_mid_ba := v_mid_ba;
        :out_mid_linked := v_mid_linked;
        :out_post_wa := v_post_wa;
        :out_post_ba := v_post_ba;
        :out_post_open := v_post_open;
        :out_post_booked := v_post_booked;
    END;
    """
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                binds = {
                    "out_ws": cur.var(int),
                    "out_pre_wa": cur.var(int),
                    "out_pre_ba": cur.var(int),
                    "out_pre_booked": cur.var(int),
                    "out_mid_wa": cur.var(int),
                    "out_mid_ba": cur.var(int),
                    "out_mid_linked": cur.var(int),
                    "out_post_wa": cur.var(int),
                    "out_post_ba": cur.var(int),
                    "out_post_open": cur.var(int),
                    "out_post_booked": cur.var(int),
                }
                cur.execute(plsql, binds)
                conn.rollback()

                pre_wa = binds["out_pre_wa"].getvalue()
                pre_ba = binds["out_pre_ba"].getvalue()
                post_wa = binds["out_post_wa"].getvalue()
                post_ba = binds["out_post_ba"].getvalue()
                passed = (
                    binds["out_mid_wa"].getvalue() == pre_wa + 1
                    and binds["out_mid_linked"].getvalue() == binds["out_pre_booked"].getvalue()
                    and post_wa == pre_wa
                    and post_ba == pre_ba
                    and binds["out_post_open"].getvalue() == 1
                    and binds["out_post_booked"].getvalue() == binds["out_pre_booked"].getvalue()
                )
                return {
                    "passed": passed,
                    "target_workshop_id": binds["out_ws"].getvalue(),
                    "pre": {"workshop_audit": pre_wa, "booking_audit": pre_ba, "active_bookings": binds["out_pre_booked"].getvalue()},
                    "mid_transaction": {
                        "workshop_audit": binds["out_mid_wa"].getvalue(),
                        "booking_audit": binds["out_mid_ba"].getvalue(),
                        "cascaded_links": binds["out_mid_linked"].getvalue(),
                    },
                    "post_rollback": {
                        "workshop_audit": post_wa,
                        "booking_audit": post_ba,
                        "workshop_restored_open": binds["out_post_open"].getvalue() == 1,
                        "active_bookings_restored": binds["out_post_booked"].getvalue(),
                    },
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)


@app.post("/api/demo/tamper-test")
def run_tamper_protection_test() -> dict[str, Any]:
    """Verify append-only immutability triggers block UPDATE/DELETE on audit tables."""
    plsql = """
    BEGIN
        BEGIN
            UPDATE workshop_audit SET new_reason = 'Tampered' WHERE ROWNUM = 1;
            :wa_update := 'ALLOWED';
        EXCEPTION
            WHEN OTHERS THEN
                :wa_update := SQLERRM;
        END;

        BEGIN
            DELETE FROM workshop_audit WHERE ROWNUM = 1;
            :wa_delete := 'ALLOWED';
        EXCEPTION
            WHEN OTHERS THEN
                :wa_delete := SQLERRM;
        END;

        BEGIN
            UPDATE booking_audit SET new_status = 'TAMPERED' WHERE ROWNUM = 1;
            :ba_update := 'ALLOWED';
        EXCEPTION
            WHEN OTHERS THEN
                :ba_update := SQLERRM;
        END;

        BEGIN
            DELETE FROM booking_audit WHERE ROWNUM = 1;
            :ba_delete := 'ALLOWED';
        EXCEPTION
            WHEN OTHERS THEN
                :ba_delete := SQLERRM;
        END;
    END;
    """
    try:
        with get_connection() as conn:
            with conn.cursor() as cur:
                binds = {
                    "wa_update": cur.var(str, 400),
                    "wa_delete": cur.var(str, 400),
                    "ba_update": cur.var(str, 400),
                    "ba_delete": cur.var(str, 400),
                }
                cur.execute(plsql, binds)
                conn.rollback()
                checks = [
                    {
                        "target": "workshop_audit",
                        "operation": "UPDATE",
                        "blocked": "ORA-20020" in (binds["wa_update"].getvalue() or ""),
                        "oracle_response": binds["wa_update"].getvalue(),
                    },
                    {
                        "target": "workshop_audit",
                        "operation": "DELETE",
                        "blocked": "ORA-20020" in (binds["wa_delete"].getvalue() or ""),
                        "oracle_response": binds["wa_delete"].getvalue(),
                    },
                    {
                        "target": "booking_audit",
                        "operation": "UPDATE",
                        "blocked": "ORA-20021" in (binds["ba_update"].getvalue() or ""),
                        "oracle_response": binds["ba_update"].getvalue(),
                    },
                    {
                        "target": "booking_audit",
                        "operation": "DELETE",
                        "blocked": "ORA-20021" in (binds["ba_delete"].getvalue() or ""),
                        "oracle_response": binds["ba_delete"].getvalue(),
                    },
                ]
                return {
                    "passed": all(c["blocked"] for c in checks),
                    "checks": checks,
                }
    except oracledb.Error as exc:
        raise_oracle_http_error(exc)
