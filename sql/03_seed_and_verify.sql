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
