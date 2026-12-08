import React, { useEffect, useState } from "react";
import { Search, ArrowRight, GitBranch, RotateCcw } from "lucide-react";
import { api } from "../api";

function ActionBadge({ action }) {
  const cls =
    action === "INSERT"
      ? "badge-insert"
      : action === "UPDATE"
      ? "badge-update"
      : "badge-delete";
  return <span className={`badge ${cls}`}>{action}</span>;
}

export default function AuditExplorer({ onTraceWorkshop, onTraceBooking, refreshKey }) {
  const [filters, setFilters] = useState({
    table: "ALL",
    user: "",
    action_type: "",
    date_from: "",
    date_to: "",
    workshop_id: "",
    student_id: "",
  });
  const [data, setData] = useState({ workshop_audit: [], booking_audit: [], actors: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadAudit = async (activeFilters = filters) => {
    setLoading(true);
    setError("");
    try {
      const res = await api.getAudit(activeFilters);
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAudit(filters);
  }, [refreshKey]);

  const handleSubmit = (e) => {
    e.preventDefault();
    loadAudit(filters);
  };

  const handleReset = () => {
    const clean = {
      table: "ALL",
      user: "",
      action_type: "",
      date_from: "",
      date_to: "",
      workshop_id: "",
      student_id: "",
    };
    setFilters(clean);
    loadAudit(clean);
  };

  return (
    <div className="stack-gap">
      {/* Filter Bar */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Append-Only Forensic Ledger</div>
            <h2 className="panel-title">Filter Audit Trail (`workshop_audit` &amp; `booking_audit`)</h2>
          </div>
        </div>
        <div className="panel-body">
          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="f-table">Audit Table</label>
              <select
                id="f-table"
                value={filters.table}
                onChange={(e) => setFilters({ ...filters, table: e.target.value })}
              >
                <option value="ALL">ALL (Both Tables)</option>
                <option value="WORKSHOPS">WORKSHOPS (workshop_audit)</option>
                <option value="BOOKINGS">BOOKINGS (booking_audit)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-action">Action Type</label>
              <select
                id="f-action"
                value={filters.action_type}
                onChange={(e) => setFilters({ ...filters, action_type: e.target.value })}
              >
                <option value="">All Actions</option>
                <option value="INSERT">INSERT</option>
                <option value="UPDATE">UPDATE</option>
                <option value="DELETE">DELETE</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-user">Session User</label>
              <input
                id="f-user"
                type="text"
                list="actor-list"
                placeholder="e.g. CSE464_PROJ"
                value={filters.user}
                onChange={(e) => setFilters({ ...filters, user: e.target.value })}
              />
              <datalist id="actor-list">
                {data.actors.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </div>
            <div className="field">
              <label htmlFor="f-ws">Workshop ID</label>
              <input
                id="f-ws"
                type="number"
                placeholder="Any"
                value={filters.workshop_id}
                onChange={(e) => setFilters({ ...filters, workshop_id: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="f-st">Student ID</label>
              <input
                id="f-st"
                type="number"
                placeholder="Any"
                value={filters.student_id}
                onChange={(e) => setFilters({ ...filters, student_id: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="f-from">Date From</label>
              <input
                id="f-from"
                type="date"
                value={filters.date_from}
                onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="f-to">Date To</label>
              <input
                id="f-to"
                type="date"
                value={filters.date_to}
                onChange={(e) => setFilters({ ...filters, date_to: e.target.value })}
              />
            </div>
            <div className="action-strip">
              <button type="submit" className="btn btn-primary" disabled={loading}>
                <Search size={13} /> Apply Filters
              </button>
              <button type="button" className="btn" onClick={handleReset}>
                <RotateCcw size={13} /> Reset
              </button>
            </div>
          </form>
          {error && <div className="status-banner error" style={{ marginTop: 12 }}>{error}</div>}
        </div>
      </div>

      {/* Workshop Audit Table */}
      {(filters.table === "ALL" || filters.table === "WORKSHOPS") && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-sub">WORKSHOP_AUDIT · Immutable Parent Log</div>
              <h2 className="panel-title">Workshop Audit Events ({data.workshop_audit.length})</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Event ID</th>
                  <th>Workshop</th>
                  <th>Action</th>
                  <th>Title Diff (Old → New)</th>
                  <th>Status Diff</th>
                  <th>Reason</th>
                  <th>Changed By</th>
                  <th>Timestamp</th>
                  <th>Trace</th>
                </tr>
              </thead>
              <tbody>
                {data.workshop_audit.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="empty-note">No matching workshop audit events.</td>
                  </tr>
                ) : (
                  data.workshop_audit.map((ev) => (
                    <tr key={ev.event_id}>
                      <td className="mono" style={{ fontWeight: 600 }}>#{ev.event_id}</td>
                      <td className="mono">W#{ev.workshop_id}</td>
                      <td><ActionBadge action={ev.action_type} /></td>
                      <td>
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_title || "NULL"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_title || "NULL"}</span>
                        </span>
                      </td>
                      <td>
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_status || "NULL"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_status || "NULL"}</span>
                        </span>
                      </td>
                      <td>{ev.new_reason || ev.old_reason || <span className="mono" style={{ color: "var(--muted)" }}>—</span>}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{ev.changed_by}</td>
                      <td className="mono" style={{ fontSize: 11.5 }}>{ev.changed_at}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onTraceWorkshop(ev.workshop_id)}
                        >
                          <GitBranch size={12} /> Trace
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Booking Audit Table */}
      {(filters.table === "ALL" || filters.table === "BOOKINGS") && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-sub">BOOKING_AUDIT · Immutable Child Log</div>
              <h2 className="panel-title">Booking Audit Events ({data.booking_audit.length})</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Event ID</th>
                  <th>Booking Key</th>
                  <th>Student</th>
                  <th>Action</th>
                  <th>Status Diff</th>
                  <th>Cause FK Link</th>
                  <th>Changed By</th>
                  <th>Timestamp</th>
                  <th>Trace</th>
                </tr>
              </thead>
              <tbody>
                {data.booking_audit.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="empty-note">No matching booking audit events.</td>
                  </tr>
                ) : (
                  data.booking_audit.map((ev) => (
                    <tr key={ev.event_id}>
                      <td className="mono" style={{ fontWeight: 600 }}>#{ev.event_id}</td>
                      <td className="mono">W#{ev.workshop_id} / S#{ev.student_id}</td>
                      <td>{ev.student_name || `Student #${ev.student_id}`}</td>
                      <td><ActionBadge action={ev.action_type} /></td>
                      <td>
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_status || "NULL"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_status || "NULL"}</span>
                        </span>
                      </td>
                      <td>
                        {ev.new_cause_id ? (
                          <span className="mono" style={{ color: "var(--crimson)", fontSize: 12 }}>
                            cause=#{ev.new_cause_id} ({ev.causal_reason})
                          </span>
                        ) : (
                          <span className="mono" style={{ color: "var(--muted)" }}>NULL</span>
                        )}
                      </td>
                      <td className="mono" style={{ fontSize: 12 }}>{ev.changed_by}</td>
                      <td className="mono" style={{ fontSize: 11.5 }}>{ev.changed_at}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onTraceBooking(ev.workshop_id, ev.student_id)}
                        >
                          <GitBranch size={12} /> Trace
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
