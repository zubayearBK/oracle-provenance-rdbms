# Top-to-Bottom Product Demo & Video Recording Guide

This guide walks you through a clean, natural **4–5 minute end-to-end demonstration** of the CSE464 Provenance-Enabled RDBMS. Instead of clicking synthetic "demo test" buttons, every requirement from the project rubric is proved **through real database actions** in the live Workshop Booking app and Oracle SQL.

---

## 0. How to Spin This Up Yourself (Cold Start & Pre-Flight Reset)

### First-Time / After Reboot Startup
**Where to run:** **Windows PowerShell** inside `d:\CSE464 Project` (run `cd "d:\CSE464 Project"` first).

1. Make sure your local **Oracle AI Database 26ai Free** service is running (port `1521` listening) and `.env` is configured (already set up for `cse464_proj` on `FREEPDB1`).
2. Start the backend and frontend containers (run in **PowerShell** inside `d:\CSE464 Project`):
   ```powershell
   docker compose up -d
   ```
   *(Use `docker compose up --build -d` only if you changed code in `backend/` or `frontend/`.)*
3. Open your own browser (Chrome, Edge, etc.) to **http://localhost:5173**.
   - You should see the green dot `CSE464_PROJ @ FREEPDB1` in the top-right corner.
   - To stop the containers later when you are done, run `docker compose down` in **PowerShell** inside `d:\CSE464 Project`.

### Resetting Demo Data Before Recording
You can reset the database directly inside **`sqlplus.exe`** (or Oracle SQL Developer):

- **Option 1 — Inside `sqlplus.exe` directly** (open `sqlplus`, type `cse464_proj/cse464_pass@localhost:1521/FREEPDB1` at `Enter user-name:`, then run at the `SQL>` prompt):
  ```sql
  @"D:\CSE464 Project\submission\01_setup.sql"
  ```
- **Option 2 — Oracle SQL Developer** (connected as `cse464_proj` on `localhost:1521/FREEPDB1`):
  Open [submission/01_setup.sql](file:///d:/CSE464%20Project/submission/01_setup.sql) and press **`F5` (Run Script)**.

After resetting, click **Refresh** in your browser at `http://localhost:5173`.

---

## Part 1 — Setup & Core Schema (~45 sec)

**What you are proving:** *Core Schema Design (10 marks) + Audit Tables & Triggers (20 marks)*

1. Show [submission/01_setup.sql](file:///d:/CSE464%20Project/submission/01_setup.sql) (or [sql/01_schema.sql](file:///d:/CSE464%20Project/sql/01_schema.sql)) briefly:
   - Point out the 3 core tables: `students`, `workshops`, `bookings`.
   - Point out the 2 audit tables: `workshop_audit`, `booking_audit` (`action_type`, `changed_by`, `changed_at`, old/new row images, `source_table`).
   - Explain the **causal link (`cause_id`)** in plain words:
     > *"In our schema, a booking literally cannot be marked `CANCELLED` out of thin air. A composite foreign key forces every cancelled booking to carry a `cause_id` pointing to an actual `CANCELLED` event for that exact same workshop inside `workshop_audit`—and that event must have a non-empty reason."*
2. **Where to run:** In **Oracle SQL Developer** (connected as `cse464_proj` on `FREEPDB1`), press **`F5`** on [submission/01_setup.sql](file:///d:/CSE464%20Project/submission/01_setup.sql) — **or** in **PowerShell** inside `d:\CSE464 Project` run the reset command from Section 0 — to show it builds cleanly with `USER_ERRORS=0`.

---

## Part 2 — Live Workshop Booking App: Proving Provenance Through Real Action (~2 min)

Switch to the browser at `http://localhost:5173` (**Workshops & Bookings** tab).

### Step A: Inspect Seeded Lineage (Why / Where / How)
1. Click **`#10 SQL Clinic`** (`CANCELLED`) in the **Workshops** table.
2. Point to the **Record History** panel on the right:
   - **Why:** Shows `"Lab unavailable"` (`Event #7`) caused the cancellation.
   - **Where it propagated:** Shows `Asha (#101)`, `Sami (#102)`, and `Rafi (#104)` automatically moved `BOOKED -> CANCELLED`.
   - **Real-world accuracy:** Shows `Nila (#103)` stayed `WITHDRAWN` (*"Left untouched — withdrew earlier"*).
   - **How it evolved:** Scroll down the timeline to show `Event #1 INSERT (SQL Lab, OPEN)` → `Event #5 UPDATE (Renamed to SQL Clinic)` → `Event #7 UPDATE (CANCELLED)`.
3. Click **`Asha (#101)`** inside that right-hand panel (or in **Bookings**) to show how a single booking links back to its parent cancellation (`cause_id = #7`).

### Step B: Execute Real Bookings, Renames, and Withdrawals
1. Under **Book a Student**, select **`#40 · PL/SQL Tuning (OPEN)`** and **`#105 · Tania`**, then click **Book Student**.
   - Point out the success banner and the new `BOOKED` row in **Bookings**.
2. Click **Rename** on **`#40 PL/SQL Tuning`**, change it to `PL/SQL Query Clinic`, and click **Save Title**.
3. Click **`#40`** in the **Workshops** table to show the right-hand timeline updated automatically with `Event #... INSERT` → `Event #... UPDATE (PL/SQL Tuning -> PL/SQL Query Clinic)`.
4. Find **`#40 PL/SQL Query Clinic · #105 Tania`** in **Bookings** and click **Withdraw**.
   - Notice `Tania` is now `WITHDRAWN` and her row shows `Final` (no more action buttons).

### Step C: Trigger a Real Cascading Cancellation
1. Click **Cancel** on **`#40 PL/SQL Query Clinic`**.
2. Enter reason: `Projector malfunction` and click **Confirm Cancellation**.
3. Immediately point to what Oracle did automatically:
   - Workshop `#40` became `CANCELLED`.
   - Active students (`Sami #102`, `Rafi #104`) automatically became `CANCELLED` with reason **`Projector malfunction`**.
   - `Tania (#105)` remained **`WITHDRAWN`**—unaffected by the cascade!

### Step D: Prove Engine Guards & Deleted-Row Recovery Naturally
1. **Concurrency / Integrity Guard:** Try booking **`#101 · Asha`** into the now-cancelled **`#40 · PL/SQL Query Clinic`**.
   - Oracle immediately rejects it with **`[ORA-20001] New bookings require an OPEN workshop and BOOKED status.`** (proven via real action, not a fake test!).
2. **Deleted-Row Provenance:**
   - Click **New Workshop / Student** at the top right of the Registration Desk.
   - Create Workshop `#50` titled `Temporary Session`, then click **Hide Setup**.
   - Click the trash icon on `#50 Temporary Session` to delete it.
   - Point out `#50` is gone from the live **Workshops** table—now switch to **Audit History** to prove its history survived!

---

## Part 3 — Audit History & Provenance SQL Queries (~1 min)

**What you are proving:** *GUI Tool (+10 bonus marks) & Provenance Queries (20 marks)*

1. On the **Audit History** tab:
   - Point out Workshop `#50`'s `INSERT` and `DELETE` events are still in **Workshop Changes**. Click **View** on `#50` to jump back and view its full deleted timeline (then return to **Audit History**).
   - Demonstrate all required rubric filters:
     - Change **Table** to `Bookings` → shows only `booking_audit`.
     - Change **Action** to `UPDATE` → shows state transitions (`BOOKED -> WITHDRAWN`, `BOOKED -> CANCELLED`).
     - Type `CSE464_PROJ` in **User** and pick today’s date in **From Date** / **To Date** → click **Filter** (then **Reset**).
2. Scroll down to **Provenance SQL Reference (8)**:
   - Open **`Q1 [WHY]`** (*Why was Asha's booking cancelled?*) and **`Q2 [WHERE]`** (*Which booking rows derived from Workshop 10 cancellation?*) and **`Q8 [WHERE + HOW]`** (*Recover deleted Workshop 30 history*) to show the exact Oracle SQL alongside the live database rows.

---

## Part 4 — SQL-Level Atomicity & Audit Tamper Protection (~45 sec)

**What you are proving:** *Innovation & Complexity (20 marks)*

**Where to run:** Directly inside **`sqlplus.exe`** (type `cse464_proj/cse464_pass@localhost:1521/FREEPDB1` at `Enter user-name:`) — **or** inside **Oracle SQL Developer**:

1. **Savepoint Rollback Proof** ([submission/03_rollback_demo.sql](file:///d:/CSE464%20Project/submission/03_rollback_demo.sql)):
   - In **`sqlplus.exe`** (at the `SQL>` prompt):
     ```sql
     @"D:\CSE464 Project\submission\03_rollback_demo.sql"
     ```
   - In **SQL Developer**: open `submission/03_rollback_demo.sql` and press **`F5`**.
   > *"Because our stored procedures don't commit internally, rolling back to a `SAVEPOINT` after cancelling Workshop 20 atomically undoes both the live cancellation and the audit records it generated."*

2. **Append-Only Audit Immutability Proof** (at the `SQL>` prompt in **`sqlplus.exe`** or SQL Developer):
   ```sql
   DELETE FROM booking_audit WHERE ROWNUM = 1;
   ```
   > *"Even as the schema owner, Oracle rejects any `UPDATE` or `DELETE` against the audit tables with `ORA-20021` (`ORA-20020` on `workshop_audit`), proving the audit trail is strictly append-only."*

---

## Rubric Coverage Quick Check

- [x] **Core Schema Design (10):** `students`, `workshops`, `bookings` with PK/FK/`CHECK` constraints.
- [x] **Audit Mechanisms (20):** `workshop_audit`, `booking_audit`, `BEFORE`/`AFTER` triggers, cascading updates, `FOR UPDATE` locking without `ORA-04091`, append-only immutability.
- [x] **Provenance Queries (20):** 8 documented **Why / Where / How** queries (`Q1`–`Q8`) in SQL and GUI.
- [x] **Innovation & Complexity (20):** 3-column composite causal FK `(cause_id, workshop_id, status)`, `SAVEPOINT` atomicity, tamper guards, Thin-Mode FastAPI + hybrid Docker.
- [x] **GUI Tool (+10 Bonus):** Clean 2-tab app displaying live data, record history timelines, and table/user/action/date filtering.
