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
