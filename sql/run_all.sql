-- =============================================================================
-- CSE464: Advanced Database Systems | Provenance-Enabled RDBMS (Oracle 26ai)
-- File: sql/run_all.sql
-- Purpose: Master runner executing cleanup, schema, triggers/procedures, and
--          seed + verification scripts in order. Uses @@ for relative path
--          resolution in both SQL*Plus and Oracle SQL Developer (F5).
-- =============================================================================
WHENEVER SQLERROR EXIT FAILURE ROLLBACK
SET SERVEROUTPUT ON
SET DEFINE OFF

@@00_cleanup.sql
@@01_schema.sql
@@02_triggers_procs.sql
@@03_seed_and_verify.sql
