-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- File: sql/01_schema.sql
-- Purpose: Core normalized schema, append-only audit tables, engine-enforced
--          composite causal foreign key, performance indexes, and NOCACHE
--          sequences.
-- =============================================================================
SET DEFINE OFF

-- 1. Core Entity: Students
CREATE TABLE students (
    student_id   NUMBER       CONSTRAINT pk_students PRIMARY KEY,
    student_name VARCHAR2(60) NOT NULL,
    CONSTRAINT ck_students_id_pos  CHECK (student_id > 0),
    CONSTRAINT ck_students_name_nn CHECK (TRIM(student_name) IS NOT NULL)
);

-- 2. Core Entity: Workshops
--    Status invariant: OPEN workshops cannot carry a cancellation reason;
--    CANCELLED workshops MUST carry a non-empty cancellation reason.
CREATE TABLE workshops (
    workshop_id NUMBER        CONSTRAINT pk_workshops PRIMARY KEY,
    title       VARCHAR2(60)  NOT NULL,
    status      VARCHAR2(12)  DEFAULT 'OPEN' NOT NULL,
    reason      VARCHAR2(100),
    CONSTRAINT ck_workshops_id_pos   CHECK (workshop_id > 0),
    CONSTRAINT ck_workshops_title_nn CHECK (TRIM(title) IS NOT NULL),
    CONSTRAINT ck_workshops_status   CHECK (status IN ('OPEN', 'CANCELLED')),
    CONSTRAINT ck_workshops_state    CHECK (
        (status = 'OPEN'      AND reason IS NULL) OR
        (status = 'CANCELLED' AND TRIM(reason) IS NOT NULL)
    )
);

-- 3. Audit Table: Workshop Provenance History
--    History survives deletion of the live workshop row.
--    UNIQUE (event_id, workshop_id, new_status) serves as the target of the
--    composite causal foreign key from BOOKINGS.
CREATE TABLE workshop_audit (
    event_id     NUMBER                   CONSTRAINT pk_workshop_audit PRIMARY KEY,
    source_table VARCHAR2(12)             DEFAULT 'WORKSHOPS' NOT NULL,
    workshop_id  NUMBER                   NOT NULL,
    action_type  VARCHAR2(6)              NOT NULL,
    old_title    VARCHAR2(60),
    new_title    VARCHAR2(60),
    old_status   VARCHAR2(12),
    new_status   VARCHAR2(12),
    old_reason   VARCHAR2(100),
    new_reason   VARCHAR2(100),
    changed_by   VARCHAR2(128)            DEFAULT SYS_CONTEXT('USERENV', 'SESSION_USER') NOT NULL,
    changed_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT ck_wa_source_table CHECK (source_table = 'WORKSHOPS'),
    CONSTRAINT ck_wa_action_type  CHECK (action_type IN ('INSERT', 'UPDATE', 'DELETE')),
    CONSTRAINT uq_workshop_audit_causal UNIQUE (event_id, workshop_id, new_status)
);

-- 4. Core Associative Entity: Bookings
--    Composite causal FK (cause_id, workshop_id, status) guarantees at the
--    database-engine level that a CANCELLED booking must reference a real
--    CANCELLED event in workshop_audit for the EXACT same workshop.
CREATE TABLE bookings (
    workshop_id NUMBER       NOT NULL CONSTRAINT fk_bookings_workshop REFERENCES workshops(workshop_id),
    student_id  NUMBER       NOT NULL CONSTRAINT fk_bookings_student  REFERENCES students(student_id),
    status      VARCHAR2(12) DEFAULT 'BOOKED' NOT NULL,
    cause_id    NUMBER,
    CONSTRAINT pk_bookings        PRIMARY KEY (workshop_id, student_id),
    CONSTRAINT ck_bookings_status CHECK (status IN ('BOOKED', 'WITHDRAWN', 'CANCELLED')),
    CONSTRAINT ck_bookings_cause  CHECK (
        (status IN ('BOOKED', 'WITHDRAWN') AND cause_id IS NULL) OR
        (status = 'CANCELLED'              AND cause_id IS NOT NULL)
    ),
    CONSTRAINT fk_bookings_causal_event FOREIGN KEY (cause_id, workshop_id, status)
        REFERENCES workshop_audit(event_id, workshop_id, new_status)
);

-- 5. Audit Table: Booking Provenance History
--    Captures INSERT/UPDATE/DELETE images plus old/new causal links.
CREATE TABLE booking_audit (
    event_id     NUMBER                   CONSTRAINT pk_booking_audit PRIMARY KEY,
    source_table VARCHAR2(12)             DEFAULT 'BOOKINGS' NOT NULL,
    workshop_id  NUMBER                   NOT NULL,
    student_id   NUMBER                   NOT NULL,
    action_type  VARCHAR2(6)              NOT NULL,
    old_status   VARCHAR2(12),
    new_status   VARCHAR2(12),
    old_cause_id NUMBER                   CONSTRAINT fk_ba_old_cause REFERENCES workshop_audit(event_id),
    new_cause_id NUMBER                   CONSTRAINT fk_ba_new_cause REFERENCES workshop_audit(event_id),
    changed_by   VARCHAR2(128)            DEFAULT SYS_CONTEXT('USERENV', 'SESSION_USER') NOT NULL,
    changed_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
    CONSTRAINT ck_ba_source_table CHECK (source_table = 'BOOKINGS'),
    CONSTRAINT ck_ba_action_type  CHECK (action_type IN ('INSERT', 'UPDATE', 'DELETE'))
);

-- 6. Supporting Indexes for Lineage & Audit Filter Queries
CREATE INDEX idx_wa_workshop_event ON workshop_audit(workshop_id, event_id);
CREATE INDEX idx_wa_changed_by     ON workshop_audit(changed_by, changed_at);
CREATE INDEX idx_ba_booking_event  ON booking_audit(workshop_id, student_id, event_id);
CREATE INDEX idx_ba_new_cause      ON booking_audit(new_cause_id);
CREATE INDEX idx_ba_changed_by     ON booking_audit(changed_by, changed_at);

-- 7. NOCACHE Sequences (strictly monotonic gap-free ordering within sessions)
CREATE SEQUENCE workshop_event_seq START WITH 1 INCREMENT BY 1 NOCACHE;
CREATE SEQUENCE booking_event_seq  START WITH 1 INCREMENT BY 1 NOCACHE;
