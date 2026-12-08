import React, { useState } from "react";
import { Plus, Ban, Trash2, Edit3, UserPlus, LogOut, ChevronDown, ChevronUp } from "lucide-react";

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
  const [showManageDrawer, setShowManageDrawer] = useState(false);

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
      `Created workshop "${newWsTitle.trim()}" (#${newWsId})`,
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
      `Registered student ${newStName.trim()} (#${newStId})`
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
      {/* Primary Booking Bar + Optional Setup Drawer */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Registration Desk</div>
            <h2 className="panel-title">Book a Student</h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowManageDrawer((v) => !v)}
          >
            {showManageDrawer ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {showManageDrawer ? "Hide Setup" : "New Workshop / Student"}
          </button>
        </div>
        <div className="panel-body stack-gap" style={{ gap: 12 }}>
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

          {showManageDrawer && (
            <div
              style={{
                borderTop: "1px solid var(--rule)",
                paddingTop: 12,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <form className="form-grid" onSubmit={handleCreateWorkshop}>
                <div className="field">
                  <label htmlFor="new-ws-id">Workshop ID</label>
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
                  <label htmlFor="new-ws-title">Title</label>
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
                  <label htmlFor="new-st-id">Student ID</label>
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
          )}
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
                  Cancel Workshop #{cancelTarget.workshop_id} ({cancelTarget.title}) — Reason Required
                </label>
                <input
                  type="text"
                  placeholder="e.g. Lab unavailable"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  required
                />
              </div>
              <div className="action-strip">
                <button type="submit" className="btn btn-danger">Confirm Cancellation</button>
                <button type="button" className="btn" onClick={() => setCancelTarget(null)}>Back</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Workshops Table */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Click any row to inspect its history</div>
            <h2 className="panel-title">Workshops ({workshops.length})</h2>
          </div>
        </div>
        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title</th>
                <th>Status</th>
                <th>Bookings</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {workshops.map((w) => {
                const isSelected =
                  selectedTarget?.kind === "workshop" &&
                  selectedTarget?.workshopId === w.workshop_id;
                const totalBookings = w.booked_count + w.cancelled_count + w.withdrawn_count;
                return (
                  <tr
                    key={w.workshop_id}
                    className={`clickable ${isSelected ? "selected" : ""}`}
                    onClick={() => onSelectWorkshop(w.workshop_id)}
                  >
                    <td className="mono" style={{ fontWeight: 600 }}>#{w.workshop_id}</td>
                    <td>
                      <strong>{w.title}</strong>
                      {w.reason && (
                        <div style={{ fontSize: 12, color: "var(--crimson)" }}>
                          Reason: {w.reason}
                        </div>
                      )}
                    </td>
                    <td><StatusBadge status={w.status} /></td>
                    <td className="mono" style={{ fontSize: 12 }}>
                      {w.booked_count} active
                      {w.cancelled_count > 0 ? ` · ${w.cancelled_count} cancelled` : ""}
                      {w.withdrawn_count > 0 ? ` · ${w.withdrawn_count} withdrawn` : ""}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {w.status === "OPEN" ? (
                        <div className="action-strip">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setRenameTarget(w);
                              setRenameTitle(w.title);
                              setCancelTarget(null);
                            }}
                          >
                            <Edit3 size={12} /> Rename
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => {
                              setCancelTarget(w);
                              setCancelReason("");
                              setRenameTarget(null);
                            }}
                          >
                            <Ban size={12} /> Cancel
                          </button>
                          {totalBookings === 0 && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                onAction(
                                  "deleteWorkshop",
                                  { workshopId: w.workshop_id },
                                  `Deleted unused workshop #${w.workshop_id} (history preserved in audit log)`,
                                  () => onSelectWorkshop(w.workshop_id)
                                )
                              }
                              title="Delete unused workshop"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          Final
                        </span>
                      )}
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
            <div className="panel-sub">Click any row to see why it is in its current state</div>
            <h2 className="panel-title">Bookings ({bookings.length})</h2>
          </div>
        </div>
        <div className="table-wrap">
          <table className="ledger-table">
            <thead>
              <tr>
                <th>Workshop</th>
                <th>Student</th>
                <th>Status</th>
                <th>Reason / Cause</th>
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
                        <span style={{ color: "var(--crimson)", fontSize: 12.5 }}>
                          {b.causal_reason}{" "}
                          <span className="mono" style={{ fontSize: 11 }}>(Event #{b.cause_id})</span>
                        </span>
                      ) : b.status === "WITHDRAWN" ? (
                        <span style={{ color: "var(--muted)", fontSize: 12 }}>Withdrew by student</span>
                      ) : (
                        <span style={{ color: "var(--muted)", fontSize: 12 }}>Active</span>
                      )}
                    </td>
                    <td onClick={(e) => e.stopPropagation()}>
                      {b.status === "BOOKED" ? (
                        <div className="action-strip">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              onAction(
                                "withdrawBooking",
                                { workshopId: b.workshop_id, studentId: b.student_id },
                                `Withdrew ${b.student_name} from ${b.workshop_title}`,
                                () => onSelectBooking(b.workshop_id, b.student_id)
                              )
                            }
                          >
                            <LogOut size={12} /> Withdraw
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              onAction(
                                "deleteBooking",
                                { workshopId: b.workshop_id, studentId: b.student_id },
                                `Removed booking (${b.workshop_id}, ${b.student_id}) — kept in audit log`,
                                () => onSelectBooking(b.workshop_id, b.student_id)
                              )
                            }
                            title="Delete booking row"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ) : (
                        <span className="mono" style={{ fontSize: 11.5, color: "var(--muted)" }}>
                          Final
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
