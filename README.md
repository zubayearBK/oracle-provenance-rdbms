# Provenance-Enabled RDBMS — Workshop Booking System (Oracle 26ai)

> **CSE464: Advanced Database Systems (Fall 2026)**
> Department of Computer Science and Engineering, **East West University**
> **Faculty:** Antu Chowdhury, Lecturer

An engine-enforced **Why, Where, and How** data provenance RDBMS built on **Oracle AI Database 26ai Free** (PL/SQL), paired with a **FastAPI** (`python-oracledb` Thin Mode) REST service and an interactive **React** Causal Provenance Ledger GUI.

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
   Every `CANCELLED` booking in `bookings` must reference an exact `CANCELLED` row in `workshop_audit` for the same workshop via:
   ```sql
   FOREIGN KEY (cause_id, workshop_id, status)
       REFERENCES workshop_audit(event_id, workshop_id, new_status)
   ```
   A booking cannot be marked `CANCELLED` without a verifiable parent workshop cancellation event and business `reason`.
2. **Concurrency Safety Without `ORA-04091` (Mutating Table):**
   `check_booking` (`BEFORE INSERT OR UPDATE`) locks the parent workshop row via `SELECT ... FOR UPDATE` **only on `INSERT`**, serializing concurrent bookings and cancellations while allowing `log_workshop` (`AFTER UPDATE`) to cascade cancellations onto `bookings` without triggering `ORA-04091`.
3. **Separated Validation & Append-Only Immutability:**
   - `check_workshop` (`BEFORE INSERT OR UPDATE`) enforces state-transition invariants (`OPEN` on insert, immutable `workshop_id`, terminal `CANCELLED`).
   - `guard_workshop_audit` (`ORA-20020`) and `guard_booking_audit` (`ORA-20021`) enforce strictly append-only audit logs by rejecting any `UPDATE` or `DELETE` at the database level.
4. **Transactional Atomicity Across Live & Audit Tables:**
   `SAVEPOINT` / `ROLLBACK TO` proofs demonstrate that rolled-back transactions atomically undo both live table mutations and trigger-generated audit rows.
5. **Interactive Causal Lineage Inspector (Bonus GUI):**
   A live web workspace displaying current registers, filterable audit logs, the 8 **Why/Where/How** provenance queries, live `SAVEPOINT` & tamper-protection proofs, and a visual **Causal Cascade Fan-Out Tracer**.

---

## Provenance Architecture

```mermaid
flowchart LR
    UI["React Provenance Ledger UI"] --> API["FastAPI (python-oracledb Thin Mode)"]
    API --> PROCS["PL/SQL API (book_student, withdraw_booking, cancel_workshop)"]
    PROCS --> CORE["Core Tables (students, workshops, bookings)"]

    CORE -->|"BEFORE triggers (check_workshop, check_booking + FOR UPDATE)"| CORE
    CORE -->|"AFTER triggers (log_workshop, log_booking)"| AUDIT["Append-Only Audit Tables (workshop_audit, booking_audit)"]
    AUDIT -->|"Composite Causal FK (cause_id, workshop_id, status)"| CORE
    AUDIT -->|"BEFORE UPDATE/DELETE (guard_workshop_audit, guard_booking_audit)"| BLOCK["ORA-20020 / ORA-20021 Tamper Block"]
```

---

## Relational & Audit Schema Overview

| Table | Role | Key Constraints & Provenance Metadata |
| --- | --- | --- |
| `students` | Master student entity | `PK (student_id)`, `student_id > 0`, non-blank `student_name` |
| `workshops` | Workshop lifecycle | `PK (workshop_id)`, `status IN ('OPEN','CANCELLED')`, `reason` invariant |
| `bookings` | Associative booking state | `PK (workshop_id, student_id)`, composite causal FK to `workshop_audit` |
| `workshop_audit` | Immutable workshop ledger | `event_id` (`NOCACHE` seq), before/after images, `changed_by` (`SESSION_USER`), `changed_at` (`TSTZ`), `UNIQUE (event_id, workshop_id, new_status)` |
| `booking_audit` | Immutable booking ledger | `event_id` (`NOCACHE` seq), before/after `status`, `old_cause_id`/`new_cause_id`, `changed_by`, `changed_at` |

See [docs/architecture.md](docs/architecture.md) for full ER details and trigger execution flow.

---

## Quick Start

### Option A: Faculty Grading in Oracle SQL Developer / SQL*Plus (`F5`)

1. Connect to a dedicated Oracle 26ai (or Oracle XE) schema (e.g., `cse464_proj` in `FREEPDB1`).
2. Run the standalone scripts in `submission/` in order using **F5 (Run Script)**:
   - `submission/01_setup.sql` — Idempotent cleanup, schema, triggers/procedures, seed data, and dynamic self-checks (`USER_ERRORS = 0`).
   - `submission/02_provenance_queries.sql` — 8 documented **Why**, **Where**, and **How** provenance queries.
   - `submission/03_rollback_demo.sql` — Dynamic `SAVEPOINT` / `ROLLBACK TO` atomicity proof.

Or run the modular scripts directly via SQL*Plus / SQL Developer from `sql/`:

```sql
@sql/run_all.sql
@sql/04_provenance_queries.sql
@sql/05_rollback_demo.sql
```

### Option B: Docker Compose + Local Oracle 26ai Free (Recommended)

1. Copy the environment template and set your Oracle credentials:
   ```bash
   cp .env.example .env
   ```
2. Ensure your Oracle 26ai database has the schema initialized (`sql/run_all.sql` or `submission/01_setup.sql`), then launch the backend + frontend stack:
   ```bash
   docker compose up --build
   ```
3. Open the GUI at **http://localhost:5173** and API docs at **http://localhost:8000/docs**.

### Option C: Full Containerized Stack (Including Oracle 26ai Free)

For machines without a local Oracle installation, use the optional `oracle` Compose profile:

```bash
cp .env.example .env
docker compose --profile oracle up --build
```

The `oracle-db` container (`container-registry.oracle.com/database/free:latest-lite`) automatically initializes `cse464_proj` and executes `submission/01_setup.sql` on first boot via `docker/oracle-init/01_init.sh`.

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
| `POST /api/demo/rollback-test` | Live `SAVEPOINT` / `ROLLBACK TO` atomicity verification |
| `POST /api/demo/tamper-test` | Live append-only immutability proof (`ORA-20020` / `ORA-20021`) |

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
├── frontend/                   # React + Vite Causal Provenance Ledger GUI + Nginx config
├── docker/oracle-init/         # Containerized Oracle 26ai initialization hook
├── docs/                       # Architecture & schema documentation
├── docker-compose.yml          # Hybrid stack (local Oracle default + optional oracle profile)
└── .env.example                # Environment variable template (never commit .env)
```
