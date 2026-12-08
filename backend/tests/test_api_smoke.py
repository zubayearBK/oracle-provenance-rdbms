"""Automated smoke tests covering all GET, POST, PATCH, DELETE, and demo endpoints."""

import os
from fastapi.testclient import TestClient

os.environ.setdefault("ORACLE_HOST", "localhost")
os.environ.setdefault("ORACLE_PORT", "1521")
os.environ.setdefault("ORACLE_SERVICE", "FREEPDB1")

from app.main import app  # noqa: E402

client = TestClient(app)


def test_health_and_initial_state() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["status"] == "ok"
    assert body["oracledb_thin"] is True
    assert body["container"] == "FREEPDB1"

    state = client.get("/api/state")
    assert state.status_code == 200, state.text
    s_data = state.json()
    assert s_data["counts"]["students"] >= 5
    assert s_data["counts"]["workshops"] >= 3
    assert s_data["counts"]["workshop_audit"] >= 7
    assert s_data["counts"]["booking_audit"] >= 14


def test_audit_filters_and_provenance_queries() -> None:
    audit_all = client.get("/api/audit?table=ALL")
    assert audit_all.status_code == 200
    assert len(audit_all.json()["workshop_audit"]) >= 7
    assert len(audit_all.json()["booking_audit"]) >= 14

    audit_filtered = client.get("/api/audit?table=WORKSHOPS&action_type=UPDATE&workshop_id=10")
    assert audit_filtered.status_code == 200
    assert len(audit_filtered.json()["workshop_audit"]) == 2

    audit_both_filtered = client.get("/api/audit?table=ALL&action_type=UPDATE&user=CSE464")
    assert audit_both_filtered.status_code == 200, audit_both_filtered.text
    assert len(audit_both_filtered.json()["workshop_audit"]) >= 2
    assert len(audit_both_filtered.json()["booking_audit"]) >= 4

    queries_resp = client.get("/api/provenance/queries")
    assert queries_resp.status_code == 200
    queries = queries_resp.json()
    assert len(queries) == 8
    assert all(q["row_count"] >= 1 for q in queries)

    ws_lineage = client.get("/api/provenance/lineage/workshop/10")
    assert ws_lineage.status_code == 200
    wl = ws_lineage.json()
    assert wl["cancel_event"]["new_reason"] == "Lab unavailable"
    assert len(wl["cascaded_booking_events"]) == 3
    assert any(b["student_id"] == 103 and b["status"] == "WITHDRAWN" for b in wl["untouched_live_bookings"])

    bk_lineage = client.get("/api/provenance/lineage/booking/10/101")
    assert bk_lineage.status_code == 200
    bl = bk_lineage.json()
    assert bl["cause_event"]["new_reason"] == "Lab unavailable"
    assert len(bl["sibling_cascades"]) == 3


def test_live_mutations_and_integrity_demos() -> None:
    # 1. Tamper protection demo (must prove ORA-20020 & ORA-20021 block UPDATE/DELETE)
    tamper = client.post("/api/demo/tamper-test")
    assert tamper.status_code == 200, tamper.text
    assert tamper.json()["passed"] is True

    # 2. Savepoint rollback demo
    rb = client.post("/api/demo/rollback-test")
    assert rb.status_code == 200, rb.text
    assert rb.json()["passed"] is True

    # 3. Create student, workshop, rename, book, withdraw, cancel another, delete booking
    r_st = client.post("/api/students", json={"student_id": 901, "student_name": "Smoke Student"})
    assert r_st.status_code == 201, r_st.text

    r_ws = client.post("/api/workshops", json={"workshop_id": 91, "title": "Smoke Workshop"})
    assert r_ws.status_code == 201, r_ws.text

    r_ren = client.patch("/api/workshops/91/title", json={"title": "Smoke Clinic"})
    assert r_ren.status_code == 200, r_ren.text

    r_bk = client.post("/api/bookings", json={"workshop_id": 91, "student_id": 901})
    assert r_bk.status_code == 201, r_bk.text

    r_st2 = client.post("/api/students", json={"student_id": 902, "student_name": "Smoke Student 2"})
    assert r_st2.status_code == 201, r_st2.text
    r_bk2 = client.post("/api/bookings", json={"workshop_id": 91, "student_id": 902})
    assert r_bk2.status_code == 201, r_bk2.text

    r_wd = client.post("/api/bookings/91/902/withdraw")
    assert r_wd.status_code == 200, r_wd.text

    r_can = client.post("/api/workshops/91/cancel", json={"reason": "Smoke cancel test"})
    assert r_can.status_code == 200, r_can.text
    cause_id = r_can.json()["cause_event_id"]
    assert cause_id is not None

    # Verify booking into cancelled workshop is rejected (400 / ORA-20001)
    r_st3 = client.post("/api/students", json={"student_id": 903, "student_name": "Smoke Student 3"})
    assert r_st3.status_code == 201
    r_bad_bk = client.post("/api/bookings", json={"workshop_id": 91, "student_id": 903})
    assert r_bad_bk.status_code == 400
    assert r_bad_bk.json()["detail"]["ora_code"] == "ORA-20001"

    # Verify workshop 92 can be created, booked, booking deleted, then workshop deleted
    r_ws2 = client.post("/api/workshops", json={"workshop_id": 92, "title": "Temp Workshop"})
    assert r_ws2.status_code == 201
    assert client.post("/api/bookings", json={"workshop_id": 92, "student_id": 903}).status_code == 201
    assert client.delete("/api/bookings/92/903").status_code == 200
    assert client.delete("/api/workshops/92").status_code == 200

    # Verify lineage of deleted workshop 92 and cancelled workshop 91
    assert client.get("/api/provenance/lineage/workshop/92").json()["is_deleted"] is True
    wl91 = client.get("/api/provenance/lineage/workshop/91").json()
    assert len(wl91["cascaded_booking_events"]) == 1
    assert wl91["cascaded_booking_events"][0]["student_id"] == 901
