import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { api } from "./api";
import OperationsWorkspace from "./components/OperationsWorkspace";
import LineageTracer from "./components/LineageTracer";
import AuditExplorer from "./components/AuditExplorer";
import QueryLab from "./components/QueryLab";

export default function App() {
  const [activeTab, setActiveTab] = useState("operations");
  const [health, setHealth] = useState(null);
  const [state, setState] = useState(null);
  const [banner, setBanner] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [selectedTarget, setSelectedTarget] = useState({ kind: "workshop", workshopId: 10 });
  const [trace, setTrace] = useState(null);
  const [traceLoading, setTraceLoading] = useState(false);

  const loadCore = useCallback(async () => {
    try {
      const [h, s] = await Promise.all([api.getHealth(), api.getState()]);
      setHealth(h);
      setState(s);
    } catch (err) {
      setBanner({ type: "error", message: `Backend connection failed: ${err.message}` });
    }
  }, []);

  const selectWorkshop = useCallback(async (workshopId) => {
    setSelectedTarget({ kind: "workshop", workshopId });
    setTraceLoading(true);
    try {
      const data = await api.getWorkshopLineage(workshopId);
      setTrace({ kind: "workshop", data });
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setTraceLoading(false);
    }
  }, []);

  const selectBooking = useCallback(async (workshopId, studentId) => {
    setSelectedTarget({ kind: "booking", workshopId, studentId });
    setTraceLoading(true);
    try {
      const data = await api.getBookingLineage(workshopId, studentId);
      setTrace({ kind: "booking", data });
    } catch (err) {
      setBanner({ type: "error", message: err.message });
    } finally {
      setTraceLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCore();
    selectWorkshop(10);
  }, [loadCore, selectWorkshop]);

  const handleAction = async (actionName, payload, successMessage, afterTrace) => {
    setBanner(null);
    try {
      if (actionName === "createStudent") await api.createStudent(payload);
      else if (actionName === "createWorkshop") await api.createWorkshop(payload);
      else if (actionName === "renameWorkshop")
        await api.renameWorkshop(payload.workshopId, payload.title);
      else if (actionName === "cancelWorkshop")
        await api.cancelWorkshop(payload.workshopId, payload.reason);
      else if (actionName === "deleteWorkshop")
        await api.deleteWorkshop(payload.workshopId);
      else if (actionName === "createBooking") await api.createBooking(payload);
      else if (actionName === "withdrawBooking")
        await api.withdrawBooking(payload.workshopId, payload.studentId);
      else if (actionName === "deleteBooking")
        await api.deleteBooking(payload.workshopId, payload.studentId);

      setBanner({ type: "success", message: successMessage });
      await loadCore();
      setRefreshKey((k) => k + 1);
      if (afterTrace) await afterTrace();
      return true;
    } catch (err) {
      setBanner({ type: "error", message: err.message });
      return false;
    }
  };

  const handleAuditTraceJump = async (kind, workshopId, studentId) => {
    setActiveTab("operations");
    if (kind === "workshop") await selectWorkshop(workshopId);
    else await selectBooking(workshopId, studentId);
  };

  return (
    <div className="app-shell">
      <header className="ledger-header">
        <div className="header-top">
          <div>
            <div className="brand-eyebrow">
              CSE464 · Advanced Database Systems · Provenance-Enabled RDBMS
            </div>
            <h1 className="brand-title">Oracle 26ai Causal Provenance Ledger</h1>
          </div>

          <div className="header-telemetry">
            <span className="telemetry-pill">
              <span className={health ? "dot-live" : "dot-err"} />
              {health
                ? `${health.session_user} @ ${health.container} (${health.oracledb_thin ? "THIN" : "THICK"})`
                : "Connecting…"}
            </span>
            {state && (
              <span className="telemetry-pill">
                Audit Events: {state.counts.workshop_audit}W / {state.counts.booking_audit}B
              </span>
            )}
            <button
              type="button"
              className="btn"
              onClick={() => {
                loadCore();
                setRefreshKey((k) => k + 1);
              }}
            >
              <RefreshCw size={13} /> Refresh
            </button>
          </div>
        </div>

        <nav className="nav-strip" aria-label="Primary sections">
          <button
            type="button"
            className={`nav-tab ${activeTab === "operations" ? "active" : ""}`}
            onClick={() => setActiveTab("operations")}
          >
            <span className="nav-index">01</span> Live Operations &amp; Causal Lineage
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "audit" ? "active" : ""}`}
            onClick={() => setActiveTab("audit")}
          >
            <span className="nav-index">02</span> Provenance Audit Explorer
          </button>
          <button
            type="button"
            className={`nav-tab ${activeTab === "queries" ? "active" : ""}`}
            onClick={() => setActiveTab("queries")}
          >
            <span className="nav-index">03</span> Provenance Query Lab &amp; Proofs
          </button>
        </nav>
      </header>

      <main className="main-content">
        {banner && (
          <div className={`status-banner ${banner.type}`} role="status">
            <span className="mono">{banner.message}</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setBanner(null)}
              aria-label="Dismiss message"
            >
              <X size={12} />
            </button>
          </div>
        )}

        {activeTab === "operations" && (
          <div className="split-grid">
            <OperationsWorkspace
              state={state}
              selectedTarget={selectedTarget}
              onSelectWorkshop={selectWorkshop}
              onSelectBooking={selectBooking}
              onAction={handleAction}
            />
            <LineageTracer
              trace={trace}
              loading={traceLoading}
              onSelectWorkshop={selectWorkshop}
              onSelectBooking={selectBooking}
            />
          </div>
        )}

        {activeTab === "audit" && (
          <AuditExplorer
            refreshKey={refreshKey}
            onTraceWorkshop={(wId) => handleAuditTraceJump("workshop", wId)}
            onTraceBooking={(wId, sId) => handleAuditTraceJump("booking", wId, sId)}
          />
        )}

        {activeTab === "queries" && (
          <QueryLab
            onMutateRefresh={() => {
              loadCore();
              setRefreshKey((k) => k + 1);
            }}
          />
        )}
      </main>
    </div>
  );
}
