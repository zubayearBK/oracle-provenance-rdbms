import React, { useEffect, useState } from "react";
import { Play, ShieldCheck, RotateCcw } from "lucide-react";
import { api } from "../api";

export default function QueryLab({ onMutateRefresh }) {
  const [queries, setQueries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [rollbackProof, setRollbackProof] = useState(null);
  const [tamperProof, setTamperProof] = useState(null);
  const [proofBusy, setProofBusy] = useState(false);
  const [error, setError] = useState("");

  const loadQueries = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.getProvenanceQueries();
      setQueries(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQueries();
  }, []);

  const handleRollbackTest = async () => {
    setProofBusy(true);
    setError("");
    try {
      const res = await api.runRollbackTest();
      setRollbackProof(res);
      onMutateRefresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setProofBusy(false);
    }
  };

  const handleTamperTest = async () => {
    setProofBusy(true);
    setError("");
    try {
      const res = await api.runTamperTest();
      setTamperProof(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setProofBusy(false);
    }
  };

  return (
    <div className="stack-gap">
      {error && <div className="status-banner error">{error}</div>}

      {/* Interactive Engine Integrity Proofs */}
      <div className="proof-grid">
        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-sub">Transaction Atomicity Proof</div>
              <h2 className="panel-title">Savepoint Rollback Test</h2>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={proofBusy}
              onClick={handleRollbackTest}
            >
              <RotateCcw size={13} /> Run Savepoint Proof
            </button>
          </div>
          <div className="panel-body">
            <p style={{ marginTop: 0, color: "var(--muted)" }}>
              Sets <span className="mono">SAVEPOINT</span>, runs <span className="mono">cancel_workshop</span>,
              verifies both live bookings and audit rows update mid-transaction, then executes{" "}
              <span className="mono">ROLLBACK TO</span> and asserts pre- and post-counts match.
            </p>
            {rollbackProof ? (
              <div className="stack-gap" style={{ gap: 10 }}>
                <span className={`badge ${rollbackProof.passed ? "badge-verified" : "badge-blocked"}`}>
                  {rollbackProof.passed ? "PASSED · ATOMICITY VERIFIED" : "FAILED"} (Workshop #{rollbackProof.target_workshop_id})
                </span>
                <div className="table-wrap">
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th>Phase</th>
                        <th>workshop_audit</th>
                        <th>booking_audit</th>
                        <th>Live Active / Linked</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="mono">1. Pre-Savepoint</td>
                        <td className="mono">{rollbackProof.pre.workshop_audit}</td>
                        <td className="mono">{rollbackProof.pre.booking_audit}</td>
                        <td className="mono">{rollbackProof.pre.active_bookings} BOOKED</td>
                      </tr>
                      <tr>
                        <td className="mono">2. Mid-Transaction</td>
                        <td className="mono">{rollbackProof.mid_transaction.workshop_audit}</td>
                        <td className="mono">{rollbackProof.mid_transaction.booking_audit}</td>
                        <td className="mono">{rollbackProof.mid_transaction.cascaded_links} CANCELLED</td>
                      </tr>
                      <tr>
                        <td className="mono">3. Post-Rollback</td>
                        <td className="mono">{rollbackProof.post_rollback.workshop_audit}</td>
                        <td className="mono">{rollbackProof.post_rollback.booking_audit}</td>
                        <td className="mono">{rollbackProof.post_rollback.active_bookings_restored} BOOKED</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="empty-note">Click &ldquo;Run Savepoint Proof&rdquo; to verify live transaction atomicity.</div>
            )}
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <div className="panel-sub">Append-Only Trigger Proof</div>
              <h2 className="panel-title">Audit Tamper-Protection Test</h2>
            </div>
            <button
              type="button"
              className="btn btn-danger"
              disabled={proofBusy}
              onClick={handleTamperTest}
            >
              <ShieldCheck size={13} /> Attempt Audit Tampering
            </button>
          </div>
          <div className="panel-body">
            <p style={{ marginTop: 0, color: "var(--muted)" }}>
              Attempts <span className="mono">UPDATE</span> and <span className="mono">DELETE</span>{" "}
              against both <span className="mono">workshop_audit</span> and{" "}
              <span className="mono">booking_audit</span> to prove <span className="mono">ORA-20020</span> /{" "}
              <span className="mono">ORA-20021</span> immutability guards block all tampering.
            </p>
            {tamperProof ? (
              <div className="stack-gap" style={{ gap: 10 }}>
                <span className={`badge ${tamperProof.passed ? "badge-verified" : "badge-blocked"}`}>
                  {tamperProof.passed ? "PASSED · ALL 4 TAMPER ATTEMPTS BLOCKED" : "FAILED"}
                </span>
                <div className="table-wrap">
                  <table className="ledger-table">
                    <thead>
                      <tr>
                        <th>Target Table</th>
                        <th>DML</th>
                        <th>Result</th>
                        <th>Oracle Engine Error</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tamperProof.checks.map((c, idx) => (
                        <tr key={idx}>
                          <td className="mono">{c.target}</td>
                          <td className="mono">{c.operation}</td>
                          <td>
                            <span className={`badge ${c.blocked ? "badge-verified" : "badge-blocked"}`}>
                              {c.blocked ? "BLOCKED" : "ALLOWED"}
                            </span>
                          </td>
                          <td className="mono" style={{ fontSize: 11.5 }}>{c.oracle_response}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="empty-note">Click &ldquo;Attempt Audit Tampering&rdquo; to test append-only triggers live.</div>
            )}
          </div>
        </div>
      </div>

      {/* 8 Faculty Provenance Queries */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Q1–Q8 · WHY / WHERE / HOW SQL Suite</div>
            <h2 className="panel-title">Live Provenance Query Lab ({queries.length} Queries)</h2>
          </div>
          <button type="button" className="btn" onClick={loadQueries} disabled={loading}>
            <Play size={13} /> Re-Run All Queries
          </button>
        </div>
        <div className="panel-body stack-gap">
          {queries.map((q) => (
            <div key={q.id} className="panel" style={{ borderColor: "var(--rule-strong)" }}>
              <div className="panel-header">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="mono" style={{ fontWeight: 700 }}>{q.code}</span>
                    <span className="badge badge-open">{q.category}</span>
                    <strong>{q.title}</strong>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>
                    {q.description}
                  </div>
                </div>
                <span className="mono" style={{ fontSize: 12 }}>
                  {q.row_count} row(s)
                </span>
              </div>
              <div className="panel-body stack-gap" style={{ gap: 12 }}>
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
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
