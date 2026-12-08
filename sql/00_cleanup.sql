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
