-- Faculty Submission Script: submission/02_provenance_queries.sql (Run with F5 after 01_setup.sql)
-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- File: sql/04_provenance_queries.sql
-- Purpose: 8 documented provenance queries covering WHY, WHERE, and HOW
--          provenance across live and deleted records.
-- =============================================================================
SET DEFINE OFF
SET PAGESIZE 100
SET LINESIZE 200
SET NULL '(null)'
COLUMN student_name    FORMAT A12
COLUMN changed_by      FORMAT A16
COLUMN changed_at_text FORMAT A27
COLUMN old_title       FORMAT A16
COLUMN new_title       FORMAT A16
COLUMN old_status      FORMAT A12
COLUMN new_status      FORMAT A12
COLUMN new_reason      FORMAT A20
COLUMN source_table    FORMAT A12
COLUMN action_type     FORMAT A8

PROMPT =========================================================================
PROMPT Q1 [WHY Provenance] Why was Asha (101) booking in Workshop 10 cancelled?
PROMPT =========================================================================
-- Traces booking_audit.new_cause_id back to the exact workshop_audit event
-- and business justification (new_reason) that triggered the cancellation.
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
  AND b.new_status  = 'CANCELLED';
-- Expected Output:
-- STUDENT_ID  STUDENT_NAME  WORKSHOP_ID  CAUSE_EVENT_ID  CANCELLATION_REASON  CANCELLED_BY  CHANGED_AT_TEXT
-- 101         Asha          10           <event_id>      Lab unavailable      CSE464_PROJ   <timestamp>

PROMPT =========================================================================
PROMPT Q2 [WHERE Provenance] Which booking rows derived from Workshop 10 cancel?
PROMPT =========================================================================
-- Forward causal lineage: locates the workshop cancellation event and lists
-- every child booking_audit transition spawned by that single source event.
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
ORDER BY b.student_id;
-- Expected Output:
-- WORKSHOPS  <event_id>  <child_id>  10  101  Asha   BOOKED  CANCELLED
-- WORKSHOPS  <event_id>  <child_id>  10  102  Sami   BOOKED  CANCELLED
-- WORKSHOPS  <event_id>  <child_id>  10  104  Rafi   BOOKED  CANCELLED

PROMPT =========================================================================
PROMPT Q3 [HOW Provenance] How did Workshop 10 evolve from creation to cancel?
PROMPT =========================================================================
-- Step-by-step transformation history comparing before/after row images.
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
ORDER BY event_id;
-- Expected Output:
-- EVENT_ID  ACTION_TYPE  OLD_TITLE   NEW_TITLE   OLD_STATUS  NEW_STATUS  NEW_REASON
-- <id1>     INSERT       (null)      SQL Lab     (null)      OPEN        (null)
-- <id2>     UPDATE       SQL Lab     SQL Clinic  OPEN        OPEN        (null)
-- <id3>     UPDATE       SQL Clinic  SQL Clinic  OPEN        CANCELLED   Lab unavailable

PROMPT =========================================================================
PROMPT Q4 [WHERE Provenance] Recover deleted booking (20, 103) from audit log
PROMPT =========================================================================
-- Even after a row is physically deleted from BOOKINGS, its pre-deletion image
-- and full lifecycle remain queryable in booking_audit.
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
ORDER BY event_id;
-- Expected Output:
-- <id1>  BOOKINGS  20  103  INSERT  (null)  BOOKED  ...
-- <id2>  BOOKINGS  20  103  DELETE  BOOKED  (null)  ...

PROMPT =========================================================================
PROMPT Q5 [WHERE Provenance] Actor attribution across BOTH audit tables
PROMPT =========================================================================
-- Summarizes every mutation performed by the current Oracle SESSION_USER
-- across WORKSHOPS and BOOKINGS, proving full actor/session accountability.
SELECT source_table,
       action_type,
       COUNT(*)       AS event_count,
       MIN(changed_at) AS first_event_at,
       MAX(changed_at) AS last_event_at
FROM (
    SELECT source_table, action_type, changed_by, changed_at FROM workshop_audit
    UNION ALL
    SELECT source_table, action_type, changed_by, changed_at FROM booking_audit
)
WHERE changed_by = SYS_CONTEXT('USERENV', 'SESSION_USER')
GROUP BY source_table, action_type
ORDER BY source_table, action_type;

PROMPT =========================================================================
PROMPT Q6 [HOW Provenance] Compare Nila (103) vs Asha (101) in Workshop 10
PROMPT =========================================================================
-- Demonstrates how Nila's WITHDRAWN status remained terminal and immune to
-- the subsequent workshop cancellation cascade, unlike Asha's BOOKED row.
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
ORDER BY b.student_id, b.event_id;
-- Expected Output:
-- 101  Asha  <e1>  INSERT  (null)  BOOKED     (null)
-- 101  Asha  <e2>  UPDATE  BOOKED  CANCELLED  <cancel_event_id>
-- 103  Nila  <e3>  INSERT  (null)  BOOKED     (null)
-- 103  Nila  <e4>  UPDATE  BOOKED  WITHDRAWN  (null)

PROMPT =========================================================================
PROMPT Q7 [WHY + HOW Provenance] Live bookings joined with causal provenance
PROMPT =========================================================================
-- Reconstructs every live booking's current status alongside the exact
-- workshop event and reason if cancelled (NULL for active/withdrawn rows).
SELECT b.workshop_id,
       w.title        AS workshop_title,
       b.student_id,
       s.student_name,
       b.status       AS booking_status,
       b.cause_id,
       wa.new_reason  AS causal_reason,
       wa.changed_by  AS causal_actor
FROM bookings b
JOIN workshops w      ON w.workshop_id = b.workshop_id
JOIN students s       ON s.student_id  = b.student_id
LEFT JOIN workshop_audit wa ON wa.event_id = b.cause_id
ORDER BY b.workshop_id, b.student_id;

PROMPT =========================================================================
PROMPT Q8 [WHERE + HOW Provenance] Recover deleted Workshop 30 full history
PROMPT =========================================================================
-- Proves history persists after parent deletion: traces Workshop 30 from
-- creation through deletion despite no row existing in WORKSHOPS.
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
ORDER BY event_id;
-- Expected Output:
-- <e1>  INSERT  (null)         Trial Session  (null)  OPEN    ...
-- <e2>  DELETE  Trial Session  (null)         OPEN    (null)  ...
