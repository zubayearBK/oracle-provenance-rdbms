# Provenance-Enabled RDBMS — Workshop Booking System (Oracle 26ai)

> **CSE464: Advanced Database Systems (Fall 2026)**
> Department of Computer Science and Engineering, **East West University**
> **Faculty:** Antu Chowdhury, Lecturer

An engine-enforced **Why, Where, and How** data provenance RDBMS built on **Oracle AI Database 26ai Free** (PL/SQL), paired with a **FastAPI** (`python-oracledb` Thin Mode) REST service and an interactive **React** Workshop Booking & Provenance GUI.

---

## Team Members

| Student ID | Name |
| --- | --- |
| `2023-2-60-107` | Syed Zubayear Bin Khaled |
| `2023-3-60-375` | Yeamin Rahman Mahid |
| `2023-3-60-487` | Abdullah Sajid |

---

## Key Architectural Highlights

1. **Engine-Enforced Causal Provenance (Composite Foreign Key):**
   Every `CANCELLED` booking in `bookings` must reference an exact `CANCELLED` row in `workshop_audit` for that same workshop via:
   ```sql
   FOREIGN KEY (cause_id, workshop_id, status)
       REFERENCES workshop_audit(event_id, workshop_id, new_status)
   ```
   A booking cannot exist in `CANCELLED` status without a verifiable parent workshop cancellation event and non-empty `reason`.
2. **Concurrency Safety Without `ORA-04091` (Mutating Table):**
   `check_booking` (`BEFORE INSERT OR UPDATE`) locks the parent workshop row via `SELECT ... FOR UPDATE` **only on `INSERT`**, serializing concurrent bookings and cancellations while allowing `log_workshop` (`AFTER UPDATE`) to cascade cancellations onto `bookings` without triggering `ORA-04091`.
3. **Separated Validation & Append-Only Immutability:**
   - `check_workshop` (`BEFORE INSERT OR UPDATE`) enforces state invariants (`OPEN` on insert, immutable `workshop_id`, terminal `CANCELLED`).
   - `guard_workshop_audit` (`ORA-20020`) and `guard_booking_audit` (`ORA-20021`) reject any `UPDATE` or `DELETE` on audit tables at the database level.
4. **Transactional Atomicity Across Live & Audit Tables:**
   `SAVEPOINT` / `ROLLBACK TO` proofs verify that rolled-back transactions atomically undo both live table changes and trigger-generated audit records.
5. **Interactive Workshop & Provenance GUI (Bonus):**
   A focused two-view web application (**Workshops & Bookings** + **Audit History**) displaying live registers, clickable record timelines with causal cascade explanations, multi-axis audit filtering (`table`, `user`, `action`, `date range`), and collapsible **Why / Where / How** SQL queries (`Q1`–`Q8`).

---

## Interface Screenshots

| Workshops & Bookings (Workshop Cancellation Cascade) | Booking History (Causal Justification) |
| --- | --- |
| ![Workshops and Workshop History](docs/screenshots/01_workshops_and_lineage.png) | ![Bookings and Booking History](docs/screenshots/02_booking_lineage.png) |

| Filterable Audit History (`workshop_audit` & `booking_audit`) | Provenance SQL Reference (`Q1`–`Q8`) |
| --- | --- |
| ![Audit History Filters](docs/screenshots/03_audit_history.png) | ![Provenance SQL Q1](docs/screenshots/04_provenance_sql_q1.png) |

---

## System & Entity-Relationship Architecture

### System Execution Flow

```mermaid
flowchart LR
    UI["React 19 Web UI (:5173)"] -->|"HTTP /api proxy"| API["FastAPI + python-oracledb Thin Mode (:8000)"]
    API -->|"TCP :1521/FREEPDB1"| PROCS["PL/SQL API (book_student, withdraw_booking, cancel_workshop)"]
    SQLDEV["SQL*Plus / SQL Developer (F5)"] --> PROCS
    PROCS -->|"BEFORE triggers (check_workshop, check_booking + FOR UPDATE)"| CORE["Core Tables (students, workshops, bookings)"]
    CORE -->|"AFTER triggers (log_workshop + cascade, log_booking)"| AUDIT["Append-Only Audit Tables (workshop_audit, booking_audit)"]
    AUDIT -->|"Composite Causal FK (cause_id, workshop_id, status)"| CORE
    AUDIT -->|"BEFORE UPDATE/DELETE (guard_workshop_audit, guard_booking_audit)"| BLOCK["ORA-20020 / ORA-20021 Tamper Block"]
```

### Relational & Audit Schema (ER Diagram)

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

Vector diagrams are also available in [docs/diagrams/er_schema.svg](docs/diagrams/er_schema.svg) and [docs/diagrams/provenance_architecture.svg](docs/diagrams/provenance_architecture.svg). Detailed trigger sequencing and provenance taxonomy notes live in [docs/architecture.md](docs/architecture.md), and the step-by-step demonstration script is in [docs/demo_walkthrough.md](docs/demo_walkthrough.md).

---

## Team Member Setup Guide (From Scratch)

For team members (**Yeamin Rahman Mahid** and **Abdullah Sajid**) setting up the project on a fresh laptop:

### 1. Clone the Repository
```bash
git clone https://github.com/zubayearBK/oracle-provenance-rdbms.git
cd oracle-provenance-rdbms
```

### 2. Choose Your Database Setup

#### Path A: Using Local Oracle 26ai Free / Oracle XE (Recommended)
1. Ensure your local Oracle instance is running on port `1521` (default PDB service: `FREEPDB1`, or `XEPDB1` on XE).
2. Connect as `SYSTEM` (or `SYS AS SYSDBA`) in SQL\*Plus or SQL Developer and create the dedicated project user:
   ```sql
   -- In CDB$ROOT, switch to your PDB first if needed:
   -- ALTER SESSION SET CONTAINER = FREEPDB1;

   CREATE USER cse464_proj IDENTIFIED BY cse464_pass
       DEFAULT TABLESPACE USERS
       TEMPORARY TABLESPACE TEMP
       QUOTA UNLIMITED ON USERS;

   GRANT CREATE SESSION, CREATE TABLE, CREATE VIEW,
         CREATE SEQUENCE, CREATE TRIGGER, CREATE PROCEDURE
   TO cse464_proj;
   ```
3. Connect as `cse464_proj` (`localhost:1521/FREEPDB1`) and initialize the schema + seed data by running `submission/01_setup.sql` (press `F5` in SQL Developer, or `@submission/01_setup.sql` in SQL\*Plus).
4. Create your local `.env` file from the template:
   ```bash
   cp .env.example .env
   ```
   Edit `.env` so `ORACLE_USER=cse464_proj`, `ORACLE_PASSWORD=cse464_pass`, `ORACLE_HOST=host.docker.internal`, `ORACLE_PORT=1521`, and `ORACLE_SERVICE=FREEPDB1` (or `XEPDB1`).
5. Make sure Docker Desktop is running, then start the backend and frontend:
   ```bash
   docker compose up --build -d
   ```
6. Open **http://localhost:5173** in your browser.

#### Path B: No Local Oracle Installed (Full Docker Stack)
1. Copy the environment file:
   ```bash
   cp .env.example .env
   ```
   Set `ORACLE_USER=cse464_proj`, `ORACLE_PASSWORD=cse464_pass`, `ORACLE_HOST=oracle-db`, `ORACLE_PORT=1521`, `ORACLE_SERVICE=FREEPDB1`.
2. Start everything (Oracle container + automatic schema init + FastAPI + React UI):
   ```bash
   docker compose --profile oracle up --build -d
   ```
   *(First boot takes ~1–2 minutes while Oracle initializes `FREEPDB1` and executes `submission/01_setup.sql`.)*
3. Open **http://localhost:5173** in your browser.

---

## Quick Start (Grading & Reference)

### Option A: Faculty Grading in Oracle SQL Developer / SQL*Plus (`F5`)

1. Connect to a dedicated Oracle 26ai (or Oracle XE) schema (e.g., `cse464_proj` in `FREEPDB1`).
2. Run the standalone scripts in `submission/` in order using **F5 (Run Script)**:
   - `submission/01_setup.sql` — Idempotent cleanup, schema, triggers/procedures, seed data, and dynamic self-checks (`USER_ERRORS = 0`).
   - `submission/02_provenance_queries.sql` — 8 documented **Why**, **Where**, and **How** provenance queries.
   - `submission/03_rollback_demo.sql` — Dynamic `SAVEPOINT` / `ROLLBACK TO` atomicity proof.

Or run the modular scripts inside `sql/` (with `sql/` as working directory so `@@` includes resolve):

```sql
@00_cleanup.sql
@01_schema.sql
@02_triggers_procs.sql
@03_seed_and_verify.sql
@04_provenance_queries.sql
@05_rollback_demo.sql
```

### Option B: Docker Compose + Local Oracle 26ai Free (Recommended)

1. Copy the environment template and set your Oracle credentials:
   ```bash
   cp .env.example .env
   ```
2. Ensure your Oracle 26ai database has the schema initialized (`submission/01_setup.sql`), then launch the backend + frontend stack:
   ```bash
   docker compose up --build -d
   ```
3. Open the GUI at **http://localhost:5173** and API docs at **http://localhost:8000/docs**.

### Option C: Full Containerized Stack (Including Oracle 26ai Free)

For machines without a local Oracle installation, use the optional `oracle` Compose profile:

```bash
cp .env.example .env
docker compose --profile oracle up --build -d
```

The `oracle-db` container (`container-registry.oracle.com/database/free:latest-lite`) automatically initializes `cse464_proj` and executes `submission/01_setup.sql` on first boot via `docker/oracle-init/01_init.sh`.

---

## Automated Verification & Tests

- **API Smoke Tests (`backend/tests/test_api_smoke.py`):**
  ```bash
  ORACLE_HOST=localhost PYTHONPATH=backend pytest -v backend/tests/test_api_smoke.py
  ```
  *(Re-run `submission/01_setup.sql` afterward to restore the clean seed dataset.)*
- **SQL Atomicity & Immutability Checks:** Run `submission/03_rollback_demo.sql` (`SAVEPOINT` proof) and confirm `DELETE FROM booking_audit WHERE ROWNUM = 1;` raises `ORA-20021`.

---

## REST API Endpoints (`backend/`)

| Method & Path | Purpose |
| --- | --- |
| `GET /api/health` | Oracle Thin-Mode connectivity, `SESSION_USER`, and PDB container check |
| `GET /api/state` | Live `students`, `workshops`, `bookings`, and audit event counts |
| `POST /api/workshops`, `PATCH /api/workshops/{id}/title`, `POST /api/workshops/{id}/cancel`, `DELETE /api/workshops/{id}` | Live workshop DML + causal cancellation cascade |
| `POST /api/bookings`, `POST /api/bookings/{ws}/{st}/withdraw`, `DELETE /api/bookings/{ws}/{st}` | Live booking DML via `book_student` / `withdraw_booking` |
| `GET /api/audit` | Filterable `workshop_audit` & `booking_audit` (`table`, `user`, `action_type`, `date_from`, `date_to`, `workshop_id`, `student_id`) |
| `GET /api/provenance/queries` | Execute all 8 **Why / Where / How** queries and return SQL + live rows |
| `GET /api/provenance/lineage/workshop/{id}` & `GET /api/provenance/lineage/booking/{ws}/{st}` | Reconstruct full evolution timelines & causal cascade graphs |
| `POST /api/demo/rollback-test` | Programmatic `SAVEPOINT` / `ROLLBACK TO` atomicity verification |
| `POST /api/demo/tamper-test` | Programmatic append-only immutability verification (`ORA-20020` / `ORA-20021`) |

---

## Repository Structure

```text
.
├── sql/                        # Modular, idempotent Oracle 26ai PL/SQL scripts
│   ├── 00_cleanup.sql
│   ├── 01_schema.sql
│   ├── 02_triggers_procs.sql
│   ├── 03_seed_and_verify.sql
│   ├── 04_provenance_queries.sql
│   ├── 05_rollback_demo.sql
│   └── run_all.sql
├── submission/                 # Standalone single-F5 scripts for SQL Developer grading
│   ├── 01_setup.sql
│   ├── 02_provenance_queries.sql
│   └── 03_rollback_demo.sql
├── backend/                    # FastAPI + python-oracledb Thin Mode service + smoke tests
├── frontend/                   # React + Vite Workshop Booking & Provenance GUI + Nginx config
├── docker/oracle-init/         # Containerized Oracle 26ai initialization hook
├── docs/                       # Architecture docs, SVG diagrams, screenshots, demo script
├── docker-compose.yml          # Hybrid stack (local Oracle default + optional oracle profile)
└── .env.example                # Environment variable template (never commit .env)
```
