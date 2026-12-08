# Architecture & Schema Reference

## 1. Entity-Relationship & Causal Lineage Model

```mermaid
erDiagram
    STUDENTS ||--o{ BOOKINGS : "places"
    WORKSHOPS ||--o{ BOOKINGS : "receives"
    WORKSHOP_AUDIT ||--o{ BOOKINGS : "causes_cancellation_via_composite_FK"
    WORKSHOP_AUDIT ||--o{ BOOKING_AUDIT : "referenced_by_old_and_new_cause"

    STUDENTS {
        NUMBER student_id PK
        VARCHAR2 student_name
    }
    WORKSHOPS {
        NUMBER workshop_id PK
        VARCHAR2 title
        VARCHAR2 status
        VARCHAR2 reason
    }
    BOOKINGS {
        NUMBER workshop_id PK
        NUMBER student_id PK
        VARCHAR2 status
        NUMBER cause_id FK
    }
    WORKSHOP_AUDIT {
        NUMBER event_id PK
        VARCHAR2 source_table
        NUMBER workshop_id
        VARCHAR2 action_type
        VARCHAR2 old_title
        VARCHAR2 new_title
        VARCHAR2 old_status
        VARCHAR2 new_status
        VARCHAR2 old_reason
        VARCHAR2 new_reason
        VARCHAR2 changed_by
        TIMESTAMP_WITH_TIME_ZONE changed_at
    }
    BOOKING_AUDIT {
        NUMBER event_id PK
        VARCHAR2 source_table
        NUMBER workshop_id
        NUMBER student_id
        VARCHAR2 action_type
        VARCHAR2 old_status
        VARCHAR2 new_status
        NUMBER old_cause_id FK
        NUMBER new_cause_id FK
        VARCHAR2 changed_by
        TIMESTAMP_WITH_TIME_ZONE changed_at
    }
```

## 2. Trigger & Lock Execution Order (Avoiding `ORA-04091`)

When a workshop cancellation and a student booking happen concurrently, Oracle serializes them cleanly without mutating-table errors:

```mermaid
sequenceDiagram
    participant C1 as Session 1 (cancel_workshop)
    participant C2 as Session 2 (book_student)
    participant W as WORKSHOPS Row
    participant B as BOOKINGS Row
    participant WA as WORKSHOP_AUDIT
    participant BA as BOOKING_AUDIT

    C1->>W: UPDATE workshops SET status='CANCELLED'
    Note over C1,W: check_workshop (BEFORE) validates OPEN -> CANCELLED
    C1->>WA: log_workshop (AFTER) inserts event_id = E
    C1->>B: log_workshop cascades UPDATE bookings SET status='CANCELLED', cause_id=E
    Note over B: check_booking (BEFORE UPDATE) skips querying WORKSHOPS -> No ORA-04091!
    B->>BA: log_booking (AFTER) records BOOKED -> CANCELLED with new_cause_id=E

    C2->>W: check_booking (BEFORE INSERT) runs SELECT status FROM workshops FOR UPDATE
    Note over C2,W: Waits on Session 1 lock, then reads status='CANCELLED' -> raises ORA-20001
```

## 3. Provenance Taxonomy Mapping

- **Why Provenance:** `booking_audit.new_cause_id -> workshop_audit.event_id` explains *why* a booking transitioned to `CANCELLED` (recovering `new_reason`, `changed_by`, and `changed_at`).
- **Where Provenance:** `source_table`, `changed_by` (`SYS_CONTEXT('USERENV','SESSION_USER')`), and forward joins from `workshop_audit.event_id -> booking_audit.new_cause_id` identify *where* rows originated and *where* cascades propagated—including deleted rows whose live records no longer exist.
- **How Provenance:** Chronological `event_id` ordering (`NOCACHE` sequences) over before/after column images (`old_*` / `new_*`) reconstructs *how* each entity evolved across `INSERT`, `UPDATE`, and `DELETE`.
