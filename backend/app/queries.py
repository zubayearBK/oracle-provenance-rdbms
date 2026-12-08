"""Catalog of documented WHY, WHERE, and HOW provenance SQL queries."""

from typing import TypedDict


class ProvenanceQueryDef(TypedDict):
    id: str
    code: str
    category: str
    title: str
    description: str
    sql: str


PROVENANCE_QUERIES: list[ProvenanceQueryDef] = [
    {
        "id": "q1",
        "code": "Q1",
        "category": "WHY",
        "title": "Why was Asha (101) booking in Workshop 10 cancelled?",
        "description": (
            "Follows booking_audit.new_cause_id back to the originating workshop_audit "
            "cancellation event and retrieves the business justification (new_reason)."
        ),
        "sql": """
SELECT b.student_id,
       s.student_name,
       w.workshop_id,
       w.event_id     AS cause_event_id,
       w.new_reason   AS cancellation_reason,
       w.changed_by   AS cancelled_by,
       TO_CHAR(w.changed_at, 'YYYY-MM-DD HH24:MI:SS TZH:TZM') AS changed_at_text
FROM booking_audit b
JOIN workshop_audit w ON w.event_id = b.new_cause_id
JOIN students s       ON s.student_id = b.student_id
WHERE b.workshop_id = 10
  AND b.student_id  = 101
  AND b.old_status  = 'BOOKED'
  AND b.new_status  = 'CANCELLED'
ORDER BY b.event_id
""".strip(),
    },
    {
        "id": "q2",
        "code": "Q2",
        "category": "WHERE",
        "title": "Which booking rows derived from Workshop 10 cancellation?",
        "description": (
            "Forward causal propagation: locates the parent workshop cancellation event "
            "and lists every child booking transition derived from that event."
        ),
        "sql": """
SELECT w.source_table,
       w.event_id     AS source_event_id,
       b.event_id     AS child_event_id,
       b.workshop_id,
       b.student_id,
       s.student_name,
       b.old_status,
       b.new_status
FROM workshop_audit w
JOIN booking_audit b ON b.new_cause_id = w.event_id
JOIN students s      ON s.student_id = b.student_id
WHERE w.workshop_id = 10
  AND w.new_status  = 'CANCELLED'
  AND b.old_status  = 'BOOKED'
  AND b.new_status  = 'CANCELLED'
ORDER BY b.student_id
""".strip(),
    },
    {
        "id": "q3",
        "code": "Q3",
        "category": "HOW",
        "title": "How did Workshop 10 evolve from creation to cancellation?",
        "description": (
            "Reconstructs the chronological transformation chain of Workshop 10 using "
            "before/after row images in workshop_audit."
        ),
        "sql": """
SELECT event_id,
       action_type,
       old_title,
       new_title,
       old_status,
       new_status,
       new_reason,
       TO_CHAR(changed_at, 'YYYY-MM-DD HH24:MI:SS TZH:TZM') AS changed_at_text
FROM workshop_audit
WHERE workshop_id = 10
ORDER BY event_id
""".strip(),
    },
    {
        "id": "q4",
        "code": "Q4",
        "category": "WHERE",
        "title": "Recover deleted booking (20, 103) from audit history",
        "description": (
            "Demonstrates that provenance survives physical DELETE: retrieves the last "
            "saved image of the deleted booking for student 103 in workshop 20."
        ),
        "sql": """
SELECT event_id,
       source_table,
       workshop_id,
       student_id,
       action_type,
       old_status,
       new_status,
       changed_by,
       TO_CHAR(changed_at, 'YYYY-MM-DD HH24:MI:SS TZH:TZM') AS changed_at_text
FROM booking_audit
WHERE workshop_id = 20
  AND student_id  = 103
ORDER BY event_id
""".strip(),
    },
    {
        "id": "q5",
        "code": "Q5",
        "category": "WHERE",
        "title": "Actor attribution across BOTH audit tables",
        "description": (
            "Aggregates every recorded DML mutation by source_table and action_type for "
            "the active Oracle SESSION_USER, proving end-to-end actor accountability."
        ),
        "sql": """
SELECT source_table,
       action_type,
       COUNT(*)        AS event_count,
       TO_CHAR(MIN(changed_at), 'YYYY-MM-DD HH24:MI:SS TZH:TZM') AS first_event_at,
       TO_CHAR(MAX(changed_at), 'YYYY-MM-DD HH24:MI:SS TZH:TZM') AS last_event_at
FROM (
    SELECT source_table, action_type, changed_by, changed_at FROM workshop_audit
    UNION ALL
    SELECT source_table, action_type, changed_by, changed_at FROM booking_audit
)
WHERE changed_by = SYS_CONTEXT('USERENV', 'SESSION_USER')
GROUP BY source_table, action_type
ORDER BY source_table, action_type
""".strip(),
    },
    {
        "id": "q6",
        "code": "Q6",
        "category": "HOW",
        "title": "Compare Nila (103) withdrawn lifecycle vs Asha (101) cancelled lifecycle",
        "description": (
            "Shows why a terminal WITHDRAWN booking remains untouched by the subsequent "
            "workshop cancellation cascade while BOOKED rows transition to CANCELLED."
        ),
        "sql": """
SELECT b.student_id,
       s.student_name,
       b.event_id,
       b.action_type,
       b.old_status,
       b.new_status,
       b.new_cause_id
FROM booking_audit b
JOIN students s ON s.student_id = b.student_id
WHERE b.workshop_id = 10
  AND b.student_id IN (101, 103)
ORDER BY b.student_id, b.event_id
""".strip(),
    },
    {
        "id": "q7",
        "code": "Q7",
        "category": "WHY + HOW",
        "title": "Live bookings joined with causal provenance",
        "description": (
            "Joins current bookings with workshops, students, and workshop_audit so every "
            "cancelled row carries its exact causal justification and responsible actor."
        ),
        "sql": """
SELECT b.workshop_id,
       w.title        AS workshop_title,
       b.student_id,
       s.student_name,
       b.status       AS booking_status,
       b.cause_id,
       wa.new_reason  AS causal_reason,
       wa.changed_by  AS causal_actor
FROM bookings b
JOIN workshops w            ON w.workshop_id = b.workshop_id
JOIN students s             ON s.student_id  = b.student_id
LEFT JOIN workshop_audit wa ON wa.event_id   = b.cause_id
ORDER BY b.workshop_id, b.student_id
""".strip(),
    },
    {
        "id": "q8",
        "code": "Q8",
        "category": "WHERE + HOW",
        "title": "Recover deleted Workshop 30 full history",
        "description": (
            "Recovers creation and deletion provenance for Workshop 30 from workshop_audit "
            "even though the parent row no longer exists in WORKSHOPS."
        ),
        "sql": """
SELECT event_id,
       action_type,
       old_title,
       new_title,
       old_status,
       new_status,
       changed_by,
       TO_CHAR(changed_at, 'YYYY-MM-DD HH24:MI:SS TZH:TZM') AS changed_at_text
FROM workshop_audit
WHERE workshop_id = 30
ORDER BY event_id
""".strip(),
    },
]
