import React, { useEffect, useState } from "react";
import { Search, ArrowRight, RotateCcw, ChevronDown } from "lucide-react";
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
  const [queries, setQueries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadAuditAndQueries = async (activeFilters = filters) => {
    setLoading(true);
    setError("");
    try {
      const [auditRes, queriesRes] = await Promise.all([
        api.getAudit(activeFilters),
        api.getProvenanceQueries(),
      ]);
      setData(auditRes);
      setQueries(queriesRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAuditAndQueries(filters);
  }, [refreshKey]);

  const handleSubmit = (e) => {
    e.preventDefault();
    loadAuditAndQueries(filters);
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
    loadAuditAndQueries(clean);
  };

  return (
    <div className="stack-gap">
      {/* Filter Bar */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Filterable Provenance Logs</div>
            <h2 className="panel-title">Audit History</h2>
          </div>
        </div>
        <div className="panel-body">
          <form className="form-grid" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="f-table">Table</label>
              <select
                id="f-table"
                value={filters.table}
                onChange={(e) => setFilters({ ...filters, table: e.target.value })}
              >
                <option value="ALL">All Tables</option>
                <option value="WORKSHOPS">Workshops</option>
                <option value="BOOKINGS">Bookings</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="f-action">Action</label>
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
              <label htmlFor="f-user">User</label>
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
              <label htmlFor="f-from">From Date</label>
              <input
                id="f-from"
                type="date"
                value={filters.date_from}
                onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="f-to">To Date</label>
              <input
                id="f-to"
                type="date"
                value={filters.date_to}
                onChange={(e) => setFilters({ ...filters, date_to: e.target.value })}
              />
            </div>
            <div className="action-strip">
              <button type="submit" className="btn btn-primary" disabled={loading}>
                <Search size={13} /> Filter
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
              <div className="panel-sub">workshop_audit</div>
              <h2 className="panel-title">Workshop Changes ({data.workshop_audit.length})</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Workshop</th>
                  <th>Action</th>
                  <th>Title Change</th>
                  <th>Status Change</th>
                  <th>Reason</th>
                  <th>User</th>
                  <th>Timestamp</th>
                  <th>History</th>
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
                      <td className="mono">#{ev.workshop_id}</td>
                      <td><ActionBadge action={ev.action_type} /></td>
                      <td>
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_title || "—"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_title || "Deleted"}</span>
                        </span>
                      </td>
                      <td>
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_status || "—"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_status || "Deleted"}</span>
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
                          View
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
              <div className="panel-sub">booking_audit</div>
              <h2 className="panel-title">Booking Changes ({data.booking_audit.length})</h2>
            </div>
          </div>
          <div className="table-wrap">
            <table className="ledger-table">
              <thead>
                <tr>
                  <th>Event</th>
                  <th>Workshop / Student</th>
                  <th>Action</th>
                  <th>Status Change</th>
                  <th>Causal Link</th>
                  <th>User</th>
                  <th>Timestamp</th>
                  <th>History</th>
                </tr>
              </thead>
              <tbody>
                {data.booking_audit.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="empty-note">No matching booking audit events.</td>
                  </tr>
                ) : (
                  data.booking_audit.map((ev) => (
                    <tr key={ev.event_id}>
                      <td className="mono" style={{ fontWeight: 600 }}>#{ev.event_id}</td>
                      <td>
                        <span className="mono">W#{ev.workshop_id}</span> ·{" "}
                        {ev.student_name || `Student #${ev.student_id}`}
                      </td>
                      <td><ActionBadge action={ev.action_type} /></td>
                      <td>
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_status || "—"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_status || "Deleted"}</span>
                        </span>
                      </td>
                      <td>
                        {ev.new_cause_id ? (
                          <span style={{ color: "var(--crimson)", fontSize: 12 }}>
                            Event #{ev.new_cause_id} ({ev.causal_reason})
                          </span>
                        ) : (
                          <span className="mono" style={{ color: "var(--muted)" }}>—</span>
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
                          View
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

      {/* Collapsible SQL Provenance Queries (Q1-Q8) */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Saved Why / Where / How SQL Queries</div>
            <h2 className="panel-title">Provenance SQL Reference ({queries.length})</h2>
          </div>
        </div>
        <div className="panel-body stack-gap" style={{ gap: 10 }}>
          {queries.map((q) => (
            <details key={q.id} className="query-details">
              <summary>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="mono" style={{ fontWeight: 700 }}>{q.code}</span>
                  <span className="badge badge-open">{q.category}</span>
                  <strong>{q.title}</strong>
                </div>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }} className="mono">
                  {q.row_count} row(s) <ChevronDown size={14} />
                </span>
              </summary>
              <div className="panel-body stack-gap" style={{ gap: 10 }}>
                <div style={{ fontSize: 13, color: "var(--muted)" }}>{q.description}</div>
                <pre className="sql-block">{q.sql}</pre>
                <div className="table-wrap">
                  {q.rows.length === 0 ? (
                    <div className="empty-note">Query returned 0 rows.</div>
                  ) : (
                    <table className="ledger-table">
                      <thead>
                        <tr>
                          {Object.keys(q.rows[0]).map((col) => (
                            <th key={col}>{col}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {q.rows.map((row, rIdx) => (
                          <tr key={rIdx}>
                            {Object.entries(row).map(([col, val]) => (
                              <td key={col} className="mono" style={{ fontSize: 12 }}>
                                {val === null ? <span style={{ color: "var(--muted)" }}>NULL</span> : String(val)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </details>
          ))}
        </div>
      </div>
    </div>
  );
}
