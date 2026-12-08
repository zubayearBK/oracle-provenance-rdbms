-- Faculty Submission Script: submission/03_rollback_demo.sql (Run with F5 after 01_setup.sql)
-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- File: sql/05_rollback_demo.sql
-- Purpose: Prove transactional atomicity across BOTH live tables and audit
--          tables using a dynamic SAVEPOINT and ROLLBACK TO comparison.
--          Leaves database state completely unchanged.
-- =============================================================================
SET SERVEROUTPUT ON
SET DEFINE OFF

DECLARE
    v_pre_wa          NUMBER;
    v_pre_ba          NUMBER;
    v_pre_booked      NUMBER;
    v_mid_linked      NUMBER;
    v_post_wa         NUMBER;
    v_post_ba         NUMBER;
    v_post_open       NUMBER;
    v_post_booked     NUMBER;
BEGIN
    -- Capture exact pre-demo counts dynamically (works regardless of prior runs)
    SELECT COUNT(*) INTO v_pre_wa FROM workshop_audit;
    SELECT COUNT(*) INTO v_pre_ba FROM booking_audit;
    SELECT COUNT(*) INTO v_pre_booked
    FROM bookings
    WHERE workshop_id = 20 AND status = 'BOOKED' AND cause_id IS NULL;

    IF v_pre_booked = 0 THEN
        RAISE_APPLICATION_ERROR(-20201, 'Precondition failed: Workshop 20 must have at least 1 BOOKED row.');
    END IF;

    SAVEPOINT before_rollback_demo;

    -- Execute a real cascading cancellation on Workshop 20
    cancel_workshop(20, 'Rollback demonstration');

    -- Verify mid-transaction state: live bookings cancelled & linked, audit counts increased
    SELECT COUNT(*) INTO v_mid_linked
    FROM bookings b
    JOIN workshop_audit w ON w.event_id = b.cause_id
    WHERE b.workshop_id = 20
      AND b.status      = 'CANCELLED'
      AND w.new_reason  = 'Rollback demonstration';

    IF v_mid_linked <> v_pre_booked THEN
        RAISE_APPLICATION_ERROR(-20202, 'Mid-transaction cascade link count mismatch.');
    END IF;

    -- Roll back to savepoint: both live rows AND trigger-written audit rows must vanish
    ROLLBACK TO before_rollback_demo;

    SELECT COUNT(*) INTO v_post_wa FROM workshop_audit;
    SELECT COUNT(*) INTO v_post_ba FROM booking_audit;
    SELECT COUNT(*) INTO v_post_open
    FROM workshops
    WHERE workshop_id = 20 AND status = 'OPEN' AND reason IS NULL;
    SELECT COUNT(*) INTO v_post_booked
    FROM bookings
    WHERE workshop_id = 20 AND status = 'BOOKED' AND cause_id IS NULL;

    IF v_post_open <> 1
       OR v_post_booked <> v_pre_booked
       OR v_post_wa <> v_pre_wa
       OR v_post_ba <> v_pre_ba THEN
        RAISE_APPLICATION_ERROR(-20203, 'Atomicity failure: live or audit state leaked past ROLLBACK TO.');
    END IF;

    DBMS_OUTPUT.PUT_LINE(
        'Rollback Demo PASSED: Workshop 20 restored to OPEN (' || v_post_booked ||
        ' active bookings); audit counts preserved at workshop_audit=' || v_post_wa ||
        ', booking_audit=' || v_post_ba || '.'
    );
EXCEPTION
    WHEN OTHERS THEN
        ROLLBACK TO before_rollback_demo;
        RAISE;
END;
/
