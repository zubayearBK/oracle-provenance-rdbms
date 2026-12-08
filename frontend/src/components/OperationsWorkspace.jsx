import React, { useState } from "react";
import { Plus, Ban, Trash2, Edit3, UserPlus, LogOut } from "lucide-react";

function StatusBadge({ status }) {
  const map = {
    OPEN: "badge-open",
    BOOKED: "badge-booked",
    WITHDRAWN: "badge-withdrawn",
    CANCELLED: "badge-cancelled",
  };
  return <span className={`badge ${map[status] || "badge-neutral"}`}>{status}</span>;
}

export default function OperationsWorkspace({
  state,
  selectedTarget,
  onSelectWorkshop,
  onSelectBooking,
  onAction,
}) {
  const [newWsId, setNewWsId] = useState("");
  const [newWsTitle, setNewWsTitle] = useState("");
  const [newStId, setNewStId] = useState("");
  const [newStName, setNewStName] = useState("");
  const [bookWsId, setBookWsId] = useState("20");
  const [bookStId, setBookStId] = useState("102");

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const workshops = state?.workshops || [];
  const bookings = state?.bookings || [];
  const students = state?.students || [];

  const handleCreateWorkshop = async (e) => {
    e.preventDefault();
    if (!newWsId || !newWsTitle.trim()) return;
    const ok = await onAction(
      "createWorkshop",
      { workshop_id: Number(newWsId), title: newWsTitle.trim() },
      `Created workshop #${newWsId} (${newWsTitle.trim()})`,
      () => onSelectWorkshop(Number(newWsId))
    );
    if (ok) {
      setNewWsId("");
      setNewWsTitle("");
    }
  };

  const handleCreateStudent = async (e) => {
    e.preventDefault();
    if (!newStId || !newStName.trim()) return;
    const ok = await onAction(
      "createStudent",
      { student_id: Number(newStId), student_name: newStName.trim() },
      `Registered student #${newStId} (${newStName.trim()})`
    );
    if (ok) {
      setNewStId("");
      setNewStName("");
    }
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    if (!bookWsId || !bookStId) return;
    const wId = Number(bookWsId);
    const sId = Number(bookStId);
    await onAction(
      "createBooking",
      { workshop_id: wId, student_id: sId },
      `Booked student #${sId} into workshop #${wId}`,
      () => onSelectBooking(wId, sId)
    );
  };

  return (
    <div className="stack-gap">
      {/* Live DML Command Strip */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Live DML Operations</div>
            <h2 className="panel-title">Execute Provenance-Tracked Mutations</h2>
          </div>
          <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
            Triggers fire synchronously in Oracle 26ai
          </span>
        </div>
        <div className="panel-body stack-gap">
          <form className="form-grid" onSubmit={handleCreateBooking}>
            <div className="field">
              <label htmlFor="book-ws">Workshop</label>
              <select
                id="book-ws"
                value={bookWsId}
                onChange={(e) => setBookWsId(e.target.value)}
              >
                {workshops.map((w) => (
                  <option key={w.workshop_id} value={w.workshop_id}>
                    #{w.workshop_id} · {w.title} ({w.status})
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="book-st">Student</label>
              <select
                id="book-st"
                value={bookStId}
                onChange={(e) => setBookStId(e.target.value)}
              >
                {students.map((s) => (
                  <option key={s.student_id} value={s.student_id}>
                    #{s.student_id} · {s.student_name}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className="btn btn-primary">
              <Plus size={14} /> Book Student
            </button>
          </form>

          <div style={{ borderTop: "1px solid var(--rule)", paddingTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <form className="form-grid" onSubmit={handleCreateWorkshop}>
              <div className="field">
                <label htmlFor="new-ws-id">New Workshop ID</label>
                <input
                  id="new-ws-id"
                  type="number"
                  min="1"
                  placeholder="e.g. 50"
                  value={newWsId}
                  onChange={(e) => setNewWsId(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="new-ws-title">Workshop Title</label>
                <input
                  id="new-ws-title"
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Query Optimization"
                  value={newWsTitle}
                  onChange={(e) => setNewWsTitle(e.target.value)}
                />
              </div>
              <button type="submit" className="btn">
                <Plus size={14} /> Create Workshop
              </button>
            </form>

            <form className="form-grid" onSubmit={handleCreateStudent}>
              <div className="field">
                <label htmlFor="new-st-id">New Student ID</label>
                <input
                  id="new-st-id"
                  type="number"
                  min="1"
                  placeholder="e.g. 106"
                  value={newStId}
                  onChange={(e) => setNewStId(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="new-st-name">Student Name</label>
                <input
                  id="new-st-name"
                  type="text"
                  maxLength={60}
                  placeholder="e.g. Farhan"
                  value={newStName}
                  onChange={(e) => setNewStName(e.target.value)}
                />
              </div>
              <button type="submit" className="btn">
                <UserPlus size={14} /> Add Student
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Inline Rename / Cancel Dialogs */}
      {renameTarget && (
        <div className="panel" style={{ borderColor: "var(--ochre)" }}>
          <div className="panel-body">
            <form
              className="form-grid"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await onAction(
                  "renameWorkshop",
                  { workshopId: renameTarget.workshop_id, title: renameTitle.trim() },
                  `Renamed workshop #${renameTarget.workshop_id} to "${renameTitle.trim()}"`,
                  () => onSelectWorkshop(renameTarget.workshop_id)
                );
                if (ok) setRenameTarget(null);
              }}
            >
              <div className="field field-wide">
                <label>Rename Workshop #{renameTarget.workshop_id}</label>
                <input
                  type="text"
                  value={renameTitle}
                  onChange={(e) => setRenameTitle(e.target.value)}
                  required
                />
              </div>
              <div className="action-strip">
                <button type="submit" className="btn btn-primary">Save Title</button>
                <button type="button" className="btn" onClick={() => setRenameTarget(null)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {cancelTarget && (
        <div className="panel" style={{ borderColor: "var(--crimson)" }}>
          <div className="panel-body">
            <form
              className="form-grid"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await onAction(
                  "cancelWorkshop",
                  { workshopId: cancelTarget.workshop_id, reason: cancelReason.trim() },
                  `Cancelled workshop #${cancelTarget.workshop_id} ("${cancelReason.trim()}")`,
                  () => onSelectWorkshop(cancelTarget.workshop_id)
                );
                if (ok) setCancelTarget(null);
              }}
            >
              <div className="field field-wide">
                <label>
                  Cancel Workshop #{cancelTarget.workshop_id} ({cancelTarget.title}) — Causal Reason
                </label>
                <input
                  type="text"
                  placeholder="Required reason (e.g. Instructor unavailable)"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  required
                />
              </div>
              <div className="action-strip">
                <button type="submit" className="btn btn-danger">Confirm Cancel Cascade</button>
                <button type="button" className="btn" onClick={() => setCancelTarget(null)}>Abort</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Workshops Table */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">WORKSHOPS · Click row to trace lineage</div>
            <h2 className="panel-title">Workshops Register ({workshops.length})</h2>
          </div>
        </div>
        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title</th>
                <th>Status</th>
                <th>Reason</th>
                <th>Bookings</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {workshops.map((w) => {
                const isSelected =
                  selectedTarget?.kind === "workshop" &&
                  selectedTarget?.workshopId === w.workshop_id;
                return (
                  <tr
                    key={w.workshop_id}
                    className={`clickable ${isSelected ? "selected" : ""}`}
                    onClick={() => onSelectWorkshop(w.workshop_id)}
                  >
                    <td className="mono" style={{ fontWeight: 600 }}>#{w.workshop_id}</td>
                    <td><strong>{w.title}</strong></td>
                    <td><StatusBadge status={w.status} /></td>
                    <td>{w.reason || <span className="mono" style={{ color: "var(--muted)" }}>—</span>}</td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {w.booked_count}B / {w.cancelled_count}C / {w.withdrawn_count}W
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="action-strip">
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            setRenameTarget(w);
                            setRenameTitle(w.title);
                            setCancelTarget(null);
                          }}
                          title="Rename workshop (will reject with ORA-20007 if CANCELLED)"
                        >
                          <Edit3 size={12} /> Rename
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={w.status === "CANCELLED"}
                          onClick={() => {
                            setCancelTarget(w);
                            setCancelReason("");
                            setRenameTarget(null);
                          }}
                        >
                          <Ban size={12} /> Cancel
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            onAction(
                              "deleteWorkshop",
                              { workshopId: w.workshop_id },
                              `Deleted workshop #${w.workshop_id} (history preserved in workshop_audit)`,
                              () => onSelectWorkshop(w.workshop_id)
                            )
                          }
                          title="Delete unused workshop (history survives in workshop_audit)"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bookings Table */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">BOOKINGS · Click row to inspect causal link</div>
            <h2 className="panel-title">Bookings Register ({bookings.length})</h2>
          </div>
        </div>
        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Workshop</th>
                <th>Student</th>
                <th>Status</th>
                <th>Cause Event</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {bookings.map((b) => {
                const isSelected =
                  selectedTarget?.kind === "booking" &&
                  selectedTarget?.workshopId === b.workshop_id &&
                  selectedTarget?.studentId === b.student_id;
                return (
                  <tr
                    key={`${b.workshop_id}-${b.student_id}`}
                    className={`clickable ${isSelected ? "selected" : ""}`}
                    onClick={() => onSelectBooking(b.workshop_id, b.student_id)}
                  >
                    <td>
                      <span className="mono" style={{ fontWeight: 600 }}>#{b.workshop_id}</span>{" "}
                      {b.workshop_title}
                    </td>
                    <td>
                      <span className="mono">#{b.student_id}</span>{" "}
                      <strong>{b.student_name}</strong>
                    </td>
                    <td><StatusBadge status={b.status} /></td>
                    <td>
                      {b.cause_id ? (
                        <span className="mono" style={{ color: "var(--crimson)", fontSize: 12 }}>
                          event #{b.cause_id} ({b.causal_reason})
                        </span>
                      ) : (
                        <span className="mono" style={{ color: "var(--muted)" }}>NULL</span>
                      )}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <div className="action-strip">
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={b.status !== "BOOKED"}
                          onClick={() =>
                            onAction(
                              "withdrawBooking",
                              { workshopId: b.workshop_id, studentId: b.student_id },
                              `Withdrew student #${b.student_id} from workshop #${b.workshop_id}`,
                              () => onSelectBooking(b.workshop_id, b.student_id)
                            )
                          }
                        >
                          <LogOut size={12} /> Withdraw
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          onClick={() =>
                            onAction(
                              "deleteBooking",
                              { workshopId: b.workshop_id, studentId: b.student_id },
                              `Deleted booking (${b.workshop_id}, ${b.student_id}) — preserved in booking_audit`,
                              () => onSelectBooking(b.workshop_id, b.student_id)
                            )
                          }
                          title="Delete booking row (audit image survives)"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Students Roster */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">STUDENTS · Normalized Master Entity</div>
            <h2 className="panel-title">Students Roster ({students.length})</h2>
          </div>
        </div>
        <div className="panel-body" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {students.map((s) => (
            <span key={s.student_id} className="telemetry-pill">
              <strong>#{s.student_id}</strong> {s.student_name}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
