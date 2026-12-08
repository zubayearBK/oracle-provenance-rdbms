-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- Faculty Submission Script: submission/01_setup.sql
-- Usage: Open in Oracle SQL Developer (or SQL*Plus) and press F5 (Run Script).
--        Idempotent: safely cleans prior project objects before recreating all
--        tables, constraints, triggers, procedures, seed data, and checks.
-- =============================================================================
WHENEVER SQLERROR EXIT FAILURE ROLLBACK
SET SERVEROUTPUT ON
SET DEFINE OFF

-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- File: sql/00_cleanup.sql
-- Purpose: Idempotent teardown of all project procedures, tables, and sequences.
--          Ignores ORA-00942 (table/view missing), ORA-02289 (sequence missing),
--          and ORA-04043 (object/procedure missing) so re-runs never fail.
-- =============================================================================
SET SERVEROUTPUT ON
SET DEFINE OFF

DECLARE
    PROCEDURE drop_object_if_exists(p_sql IN VARCHAR2) IS
    BEGIN
        EXECUTE IMMEDIATE p_sql;
    EXCEPTION
        WHEN OTHERS THEN
            -- ORA-00942: table or view does not exist
            -- ORA-02289: sequence does not exist
            -- ORA-04043: object does not exist
            IF SQLCODE NOT IN (-942, -2289, -4043) THEN
                RAISE;
            END IF;
    END drop_object_if_exists;
BEGIN
    -- Drop stored procedures first
    drop_object_if_exists('DROP PROCEDURE book_student');
    drop_object_if_exists('DROP PROCEDURE withdraw_booking');
    drop_object_if_exists('DROP PROCEDURE cancel_workshop');

    -- Drop tables in dependency order (triggers are dropped with their tables)
    drop_object_if_exists('DROP TABLE booking_audit CASCADE CONSTRAINTS PURGE');
    drop_object_if_exists('DROP TABLE bookings CASCADE CONSTRAINTS PURGE');
    drop_object_if_exists('DROP TABLE workshop_audit CASCADE CONSTRAINTS PURGE');
    drop_object_if_exists('DROP TABLE workshops CASCADE CONSTRAINTS PURGE');
    drop_object_if_exists('DROP TABLE students CASCADE CONSTRAINTS PURGE');

    -- Drop audit event sequences
    drop_object_if_exists('DROP SEQUENCE booking_event_seq');
    drop_object_if_exists('DROP SEQUENCE workshop_event_seq');

    DBMS_OUTPUT.PUT_LINE('Cleanup complete: all prior CSE464 provenance objects removed (if present).');
END;
/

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

-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- File: sql/02_triggers_procs.sql
-- Purpose: Validation triggers (BEFORE), provenance logging & cascade triggers
--          (AFTER), append-only immutability guards, and transactional API
--          stored procedures.
-- =============================================================================
SET DEFINE OFF

-- -----------------------------------------------------------------------------
-- 1. BEFORE Trigger on BOOKINGS: Concurrency-Safe Validation
--    Locks the parent workshop row via SELECT ... FOR UPDATE ONLY on INSERT so
--    concurrent bookings and workshop cancellations serialize cleanly.
--    Updates skip querying WORKSHOPS, preventing ORA-04091 (mutating table)
--    when log_workshop cascades cancellations down to BOOKINGS.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER check_booking
BEFORE INSERT OR UPDATE ON bookings
FOR EACH ROW
DECLARE
    v_status workshops.status%TYPE;
BEGIN
    IF INSERTING THEN
        SELECT status INTO v_status
        FROM workshops
        WHERE workshop_id = :NEW.workshop_id
        FOR UPDATE;

        IF v_status <> 'OPEN' OR :NEW.status <> 'BOOKED' THEN
            RAISE_APPLICATION_ERROR(-20001, 'New bookings require an OPEN workshop and BOOKED status.');
        END IF;
    ELSIF UPDATING THEN
        IF :NEW.workshop_id <> :OLD.workshop_id OR :NEW.student_id <> :OLD.student_id THEN
            RAISE_APPLICATION_ERROR(-20002, 'A booking composite key (workshop_id, student_id) cannot change.');
        END IF;

        IF :OLD.status <> 'BOOKED' THEN
            RAISE_APPLICATION_ERROR(-20003, 'A WITHDRAWN or CANCELLED booking is final and cannot be modified.');
        END IF;
    END IF;
EXCEPTION
    WHEN NO_DATA_FOUND THEN
        RAISE_APPLICATION_ERROR(-20004, 'Target workshop does not exist.');
END;
/
SHOW ERRORS

-- -----------------------------------------------------------------------------
-- 2. BEFORE Trigger on WORKSHOPS: Business-Rule Validation
--    Separated from log_workshop so state-transition guards execute BEFORE the
--    row is written and before any AFTER-trigger logging occurs.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER check_workshop
BEFORE INSERT OR UPDATE ON workshops
FOR EACH ROW
BEGIN
    IF INSERTING THEN
        IF :NEW.status <> 'OPEN' THEN
            RAISE_APPLICATION_ERROR(-20005, 'A new workshop must start with OPEN status.');
        END IF;
    ELSIF UPDATING THEN
        IF :NEW.workshop_id <> :OLD.workshop_id THEN
            RAISE_APPLICATION_ERROR(-20006, 'Workshop ID is immutable and cannot change.');
        END IF;

        IF :OLD.status = 'CANCELLED' THEN
            RAISE_APPLICATION_ERROR(-20007, 'A CANCELLED workshop is final and cannot be modified.');
        END IF;
    END IF;
END;
/
SHOW ERRORS

-- -----------------------------------------------------------------------------
-- 3. AFTER Trigger on WORKSHOPS: Audit Logging & Causal Cascade
--    Logs INSERT/UPDATE/DELETE images to workshop_audit. On OPEN -> CANCELLED
--    transitions, cascades cancellation to active BOOKED rows while stamping
--    cause_id = v_event so the causal FK proves why each booking was cancelled.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER log_workshop
AFTER INSERT OR UPDATE OR DELETE ON workshops
FOR EACH ROW
DECLARE
    v_event  NUMBER;
    v_action VARCHAR2(6);
BEGIN
    IF INSERTING THEN
        v_action := 'INSERT';
    ELSIF UPDATING THEN
        v_action := 'UPDATE';
    ELSE
        v_action := 'DELETE';
    END IF;

    SELECT workshop_event_seq.NEXTVAL INTO v_event FROM dual;

    INSERT INTO workshop_audit (
        event_id, workshop_id, action_type,
        old_title, new_title, old_status, new_status, old_reason, new_reason
    ) VALUES (
        v_event,
        COALESCE(:NEW.workshop_id, :OLD.workshop_id),
        v_action,
        :OLD.title,  :NEW.title,
        :OLD.status, :NEW.status,
        :OLD.reason, :NEW.reason
    );

    IF UPDATING AND :OLD.status = 'OPEN' AND :NEW.status = 'CANCELLED' THEN
        UPDATE bookings
        SET status   = 'CANCELLED',
            cause_id = v_event
        WHERE workshop_id = :NEW.workshop_id
          AND status      = 'BOOKED';
    END IF;
END;
/
SHOW ERRORS

-- -----------------------------------------------------------------------------
-- 4. AFTER Trigger on BOOKINGS: Before/After Image Capture
--    Captures INSERT, UPDATE, and DELETE images in one unified INSERT.
--    COALESCE selects the non-null key across INSERT (:NEW) and DELETE (:OLD).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER log_booking
AFTER INSERT OR UPDATE OR DELETE ON bookings
FOR EACH ROW
DECLARE
    v_action VARCHAR2(6);
BEGIN
    IF INSERTING THEN
        v_action := 'INSERT';
    ELSIF UPDATING THEN
        v_action := 'UPDATE';
    ELSE
        v_action := 'DELETE';
    END IF;

    INSERT INTO booking_audit (
        event_id, workshop_id, student_id, action_type,
        old_status, new_status, old_cause_id, new_cause_id
    ) VALUES (
        booking_event_seq.NEXTVAL,
        COALESCE(:NEW.workshop_id, :OLD.workshop_id),
        COALESCE(:NEW.student_id,  :OLD.student_id),
        v_action,
        :OLD.status,   :NEW.status,
        :OLD.cause_id, :NEW.cause_id
    );
END;
/
SHOW ERRORS

-- -----------------------------------------------------------------------------
-- 5. Append-Only Immutability Guards on Audit Tables
--    Guarantee tamper-resistance: any UPDATE or DELETE against provenance logs
--    is rejected at the engine level.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE TRIGGER guard_workshop_audit
BEFORE UPDATE OR DELETE ON workshop_audit
FOR EACH ROW
BEGIN
    RAISE_APPLICATION_ERROR(-20020, 'Audit immutability violation: workshop_audit is append-only; UPDATE and DELETE are prohibited.');
END;
/
SHOW ERRORS

CREATE OR REPLACE TRIGGER guard_booking_audit
BEFORE UPDATE OR DELETE ON booking_audit
FOR EACH ROW
BEGIN
    RAISE_APPLICATION_ERROR(-20021, 'Audit immutability violation: booking_audit is append-only; UPDATE and DELETE are prohibited.');
END;
/
SHOW ERRORS

-- -----------------------------------------------------------------------------
-- 6. Stored Procedures (Caller-Controlled Transactions: No COMMIT Inside)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE cancel_workshop (
    p_workshop_id IN NUMBER,
    p_reason      IN VARCHAR2
) AS
BEGIN
    IF TRIM(p_reason) IS NULL THEN
        RAISE_APPLICATION_ERROR(-20008, 'A non-empty cancellation reason is required.');
    END IF;

    UPDATE workshops
    SET status = 'CANCELLED',
        reason = TRIM(p_reason)
    WHERE workshop_id = p_workshop_id
      AND status      = 'OPEN';

    IF SQL%ROWCOUNT = 0 THEN
        RAISE_APPLICATION_ERROR(-20009, 'No OPEN workshop matches the given workshop_id.');
    END IF;
END cancel_workshop;
/
SHOW ERRORS

CREATE OR REPLACE PROCEDURE book_student (
    p_workshop_id IN NUMBER,
    p_student_id  IN NUMBER
) AS
    v_exists NUMBER;
BEGIN
    SELECT COUNT(*) INTO v_exists
    FROM students
    WHERE student_id = p_student_id;

    IF v_exists = 0 THEN
        RAISE_APPLICATION_ERROR(-20010, 'Target student does not exist.');
    END IF;

    INSERT INTO bookings (workshop_id, student_id, status)
    VALUES (p_workshop_id, p_student_id, 'BOOKED');
EXCEPTION
    WHEN DUP_VAL_ON_INDEX THEN
        RAISE_APPLICATION_ERROR(-20011, 'Student already has a booking record for this workshop.');
END book_student;
/
SHOW ERRORS

CREATE OR REPLACE PROCEDURE withdraw_booking (
    p_workshop_id IN NUMBER,
    p_student_id  IN NUMBER
) AS
BEGIN
    UPDATE bookings
    SET status = 'WITHDRAWN'
    WHERE workshop_id = p_workshop_id
      AND student_id  = p_student_id
      AND status      = 'BOOKED';

    IF SQL%ROWCOUNT = 0 THEN
        RAISE_APPLICATION_ERROR(-20012, 'No active BOOKED record found to withdraw.');
    END IF;
END withdraw_booking;
/
SHOW ERRORS

-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- File: sql/03_seed_and_verify.sql
-- Purpose: Populate realistic demo data and run dynamic PL/SQL assertions
--          covering causal lineage, immutability guards, business-rule guards,
--          and zero compilation errors.
-- =============================================================================
SET SERVEROUTPUT ON
SET DEFINE OFF

-- 1. Seed Students
INSERT INTO students (student_id, student_name) VALUES (101, 'Asha');
INSERT INTO students (student_id, student_name) VALUES (102, 'Sami');
INSERT INTO students (student_id, student_name) VALUES (103, 'Nila');
INSERT INTO students (student_id, student_name) VALUES (104, 'Rafi');
INSERT INTO students (student_id, student_name) VALUES (105, 'Tania');

-- 2. Seed Workshops
INSERT INTO workshops (workshop_id, title) VALUES (10, 'SQL Lab');
INSERT INTO workshops (workshop_id, title) VALUES (20, 'Data Modelling');
INSERT INTO workshops (workshop_id, title) VALUES (30, 'Trial Session');
INSERT INTO workshops (workshop_id, title) VALUES (40, 'PL/SQL Tuning');

-- 3. Seed Bookings via Stored Procedure & Direct Insert
BEGIN
    book_student(10, 101);
    book_student(10, 102);
    book_student(10, 103);
    book_student(10, 104);
    book_student(20, 101);
    book_student(20, 103);
    book_student(20, 105);
    book_student(40, 102);
    book_student(40, 104);
END;
/

-- 4. Realistic Lifecycle Operations
--    - Nila (103) withdraws from Workshop 10 (final state; later cascade skips her)
--    - Mistaken booking for Nila (103) in Workshop 20 is deleted (survives in audit)
--    - Workshop 10 is renamed before eventual cancellation
--    - Unused Workshop 30 is deleted (history survives in workshop_audit)
--    - Workshop 10 is cancelled via cancel_workshop -> cascades to BOOKED rows (101, 102, 104)
BEGIN
    withdraw_booking(10, 103);
END;
/

DELETE FROM bookings WHERE workshop_id = 20 AND student_id = 103;
UPDATE workshops SET title = 'SQL Clinic' WHERE workshop_id = 10;
DELETE FROM workshops WHERE workshop_id = 30;

BEGIN
    cancel_workshop(10, 'Lab unavailable');
END;
/

COMMIT;

-- 5. Dynamic Verification Suite (No hardcoded sequence IDs)
DECLARE
    v_compile_errors    NUMBER;
    v_cancel_event_id   NUMBER;
    v_cascaded_count    NUMBER;
    v_withdrawn_count   NUMBER;
    v_deleted_workshop  NUMBER;
    v_deleted_booking   NUMBER;
    v_tamper_blocked    BOOLEAN;
BEGIN
    -- 5a. Ensure zero PL/SQL trigger/procedure compilation errors
    SELECT COUNT(*) INTO v_compile_errors FROM user_errors;
    IF v_compile_errors <> 0 THEN
        RAISE_APPLICATION_ERROR(-20101, 'Compilation errors detected in USER_ERRORS.');
    END IF;

    -- 5b. Dynamically fetch the cancellation event_id for Workshop 10
    SELECT MAX(event_id) INTO v_cancel_event_id
    FROM workshop_audit
    WHERE workshop_id = 10
      AND action_type = 'UPDATE'
      AND new_status  = 'CANCELLED';

    IF v_cancel_event_id IS NULL THEN
        RAISE_APPLICATION_ERROR(-20102, 'Workshop 10 cancellation event not recorded in workshop_audit.');
    END IF;

    -- 5c. Verify active bookings (101, 102, 104) became CANCELLED linked to v_cancel_event_id
    SELECT COUNT(*) INTO v_cascaded_count
    FROM bookings
    WHERE workshop_id = 10
      AND status      = 'CANCELLED'
      AND cause_id    = v_cancel_event_id;

    IF v_cascaded_count <> 3 THEN
        RAISE_APPLICATION_ERROR(-20103, 'Expected 3 cascaded CANCELLED bookings linked dynamically to workshop_audit.');
    END IF;

    -- 5d. Verify withdrawn booking (103) was left untouched with cause_id IS NULL
    SELECT COUNT(*) INTO v_withdrawn_count
    FROM bookings
    WHERE workshop_id = 10
      AND student_id  = 103
      AND status      = 'WITHDRAWN'
      AND cause_id    IS NULL;

    IF v_withdrawn_count <> 1 THEN
        RAISE_APPLICATION_ERROR(-20104, 'Withdrawn booking for student 103 was unexpectedly altered.');
    END IF;

    -- 5e. Verify deleted workshop 30 and deleted booking (20, 103) survive in audit logs
    SELECT COUNT(*) INTO v_deleted_workshop
    FROM workshop_audit
    WHERE workshop_id = 30 AND action_type = 'DELETE' AND new_status IS NULL;

    SELECT COUNT(*) INTO v_deleted_booking
    FROM booking_audit
    WHERE workshop_id = 20 AND student_id = 103 AND action_type = 'DELETE' AND new_status IS NULL;

    IF v_deleted_workshop <> 1 OR v_deleted_booking <> 1 THEN
        RAISE_APPLICATION_ERROR(-20105, 'Deleted row provenance missing from audit tables.');
    END IF;

    -- 5f. Negative Test 1: workshop_audit UPDATE must be blocked by guard_workshop_audit (-20020)
    v_tamper_blocked := FALSE;
    BEGIN
        UPDATE workshop_audit SET new_reason = 'Tampered' WHERE event_id = v_cancel_event_id;
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLCODE = -20020 THEN
                v_tamper_blocked := TRUE;
            ELSE
                RAISE;
            END IF;
    END;
    IF NOT v_tamper_blocked THEN
        RAISE_APPLICATION_ERROR(-20106, 'Immutability failure: UPDATE on workshop_audit was not blocked.');
    END IF;

    -- 5g. Negative Test 2: workshop_audit DELETE must be blocked by guard_workshop_audit (-20020)
    v_tamper_blocked := FALSE;
    BEGIN
        DELETE FROM workshop_audit WHERE event_id = v_cancel_event_id;
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLCODE = -20020 THEN
                v_tamper_blocked := TRUE;
            ELSE
                RAISE;
            END IF;
    END;
    IF NOT v_tamper_blocked THEN
        RAISE_APPLICATION_ERROR(-20107, 'Immutability failure: DELETE on workshop_audit was not blocked.');
    END IF;

    -- 5h. Negative Test 3: booking_audit DELETE must be blocked by guard_booking_audit (-20021)
    v_tamper_blocked := FALSE;
    BEGIN
        DELETE FROM booking_audit WHERE ROWNUM = 1;
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLCODE = -20021 THEN
                v_tamper_blocked := TRUE;
            ELSE
                RAISE;
            END IF;
    END;
    IF NOT v_tamper_blocked THEN
        RAISE_APPLICATION_ERROR(-20108, 'Immutability failure: DELETE on booking_audit was not blocked.');
    END IF;

    -- 5i. Negative Test 4: Booking into a CANCELLED workshop must be rejected (-20001)
    v_tamper_blocked := FALSE;
    BEGIN
        book_student(10, 105);
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLCODE = -20001 THEN
                v_tamper_blocked := TRUE;
            ELSE
                RAISE;
            END IF;
    END;
    IF NOT v_tamper_blocked THEN
        RAISE_APPLICATION_ERROR(-20109, 'Validation failure: booking into CANCELLED workshop 10 was not blocked.');
    END IF;

    -- 5j. Negative Test 5: Modifying a CANCELLED workshop must be rejected (-20007)
    v_tamper_blocked := FALSE;
    BEGIN
        UPDATE workshops SET title = 'Reopened Lab' WHERE workshop_id = 10;
    EXCEPTION
        WHEN OTHERS THEN
            IF SQLCODE = -20007 THEN
                v_tamper_blocked := TRUE;
            ELSE
                RAISE;
            END IF;
    END;
    IF NOT v_tamper_blocked THEN
        RAISE_APPLICATION_ERROR(-20110, 'Validation failure: modifying CANCELLED workshop 10 was not blocked.');
    END IF;

    DBMS_OUTPUT.PUT_LINE(
        'Verification PASSED: USER_ERRORS=0, Workshop 10 cancel event_id=' || v_cancel_event_id ||
        ', cascaded_bookings=' || v_cascaded_count ||
        ', withdrawn_preserved=' || v_withdrawn_count ||
        ', immutability & business guards verified.'
    );
END;
/
