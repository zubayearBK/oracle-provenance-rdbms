import React from "react";
import { GitBranch, ShieldAlert, ArrowRight, CheckCircle2 } from "lucide-react";

function ActionBadge({ action }) {
  const cls =
    action === "INSERT"
      ? "badge-insert"
      : action === "UPDATE"
      ? "badge-update"
      : "badge-delete";
  return <span className={`badge ${cls}`}>{action}</span>;
}

function StatusBadge({ status }) {
  if (!status) return <span className="badge badge-neutral">NULL</span>;
  const map = {
    OPEN: "badge-open",
    BOOKED: "badge-booked",
    WITHDRAWN: "badge-withdrawn",
    CANCELLED: "badge-cancelled",
  };
  return <span className={`badge ${map[status] || "badge-neutral"}`}>{status}</span>;
}

export default function LineageTracer({ trace, loading, onSelectBooking, onSelectWorkshop }) {
  if (loading) {
    return (
      <div className="panel tracer-sticky">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Causal Lineage Tracer</div>
            <h2 className="panel-title">Inspecting Oracle History…</h2>
          </div>
        </div>
        <div className="panel-body">
          <div className="empty-note">Querying `workshop_audit` and `booking_audit`…</div>
        </div>
      </div>
    );
  }

  if (!trace) {
    return (
      <div className="panel tracer-sticky">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Signature View · Why / Where / How</div>
            <h2 className="panel-title">Causal Lineage Tracer</h2>
          </div>
          <GitBranch size={18} />
        </div>
        <div className="panel-body">
          <div className="empty-note">
            Select any row in <strong>Workshops</strong>, <strong>Bookings</strong>, or{" "}
            <strong>Audit Ledger</strong> to reconstruct its evolution timeline, causal{" "}
            <span className="mono">cause_id</span> foreign key bridge, and cascade fan-out.
          </div>
        </div>
      </div>
    );
  }

  if (trace.kind === "workshop") {
    const d = trace.data;
    return (
      <div className="panel tracer-sticky">
        <div className="panel-header">
          <div>
            <div className="panel-sub">Workshop Lineage · ID {d.workshop_id}</div>
            <h2 className="panel-title">
              {d.live_workshop ? d.live_workshop.title : `Deleted Workshop #${d.workshop_id}`}
            </h2>
          </div>
          {d.is_deleted ? (
            <span className="badge badge-delete">DELETED (AUDIT RECOVERED)</span>
          ) : (
            <StatusBadge status={d.live_workshop?.status} />
          )}
        </div>

        <div className="panel-body stack-gap">
          {/* Signature Causal Cascade Fan-Out Diagram */}
          {d.cancel_event && (
            <div className="causal-diagram">
              <div className="panel-sub" style={{ marginBottom: 8 }}>
                WHY &amp; WHERE · Composite Causal FK Fan-Out
              </div>

              <div className="causal-node cause-root">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <strong className="mono">workshop_audit.event_id = #{d.cancel_event.event_id}</strong>
                  <StatusBadge status="CANCELLED" />
                </div>
                <div style={{ marginTop: 4, fontSize: 13 }}>
                  <strong>Reason:</strong> {d.cancel_event.new_reason}
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 3 }}>
                  Actor: {d.cancel_event.changed_by} · {d.cancel_event.changed_at}
                </div>
              </div>

              <div className="causal-bridge">
                <span className="fk-label">
                  FK (cause_id={d.cancel_event.event_id}, workshop_id={d.workshop_id}, status=&apos;CANCELLED&apos;)
                </span>

                {d.cascaded_booking_events.length === 0 ? (
                  <div className="causal-node">No active BOOKED rows existed at cancellation time.</div>
                ) : (
                  d.cascaded_booking_events.map((ev) => (
                    <div
                      key={ev.event_id}
                      className="causal-node branch-cancelled"
                      style={{ cursor: "pointer" }}
                      onClick={() => onSelectBooking(ev.workshop_id, ev.student_id)}
                      title="Click to inspect student booking lineage"
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>
                          <strong>{ev.student_name || `Student #${ev.student_id}`}</strong>{" "}
                          <span className="mono" style={{ color: "var(--muted)" }}>
                            (#{ev.student_id})
                          </span>
                        </span>
                        <span className="diff-pill">
                          <StatusBadge status={ev.old_status} />
                          <ArrowRight size={12} />
                          <StatusBadge status={ev.new_status} />
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                        booking_audit #{ev.event_id} · new_cause_id = #{ev.new_cause_id}
                      </div>
                    </div>
                  ))
                )}

                {d.untouched_live_bookings.map((b) => (
                  <div
                    key={b.student_id}
                    className="causal-node branch-withdrawn"
                    style={{ cursor: "pointer" }}
                    onClick={() => onSelectBooking(b.workshop_id, b.student_id)}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span>
                        <strong>{b.student_name}</strong>{" "}
                        <span className="mono" style={{ color: "var(--muted)" }}>
                          (#{b.student_id})
                        </span>
                      </span>
                      <StatusBadge status={b.status} />
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: "var(--ochre)", marginTop: 3 }}>
                      Untouched by cascade · cause_id IS NULL (terminal prior to cancel)
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* HOW: Step-by-step Workshop Timeline */}
          <div>
            <div className="panel-sub" style={{ marginBottom: 8 }}>
              HOW · Workshop Evolution ({d.workshop_history.length} events)
            </div>
            <div className="timeline-list">
              {d.workshop_history.map((ev) => (
                <div key={ev.event_id} className="timeline-item">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span className="mono" style={{ fontWeight: 600 }}>
                      event #{ev.event_id}
                    </span>
                    <ActionBadge action={ev.action_type} />
                  </div>
                  <div style={{ marginTop: 6, fontSize: 12.5 }}>
                    {ev.old_title !== ev.new_title && (
                      <div>
                        Title:{" "}
                        <span className="diff-pill">
                          <span className="diff-old">{ev.old_title || "NULL"}</span>
                          <ArrowRight size={11} />
                          <span className="diff-new">{ev.new_title || "NULL"}</span>
                        </span>
                      </div>
                    )}
                    <div>
                      Status:{" "}
                      <span className="diff-pill">
                        <StatusBadge status={ev.old_status} />
                        <ArrowRight size={11} />
                        <StatusBadge status={ev.new_status} />
                      </span>
                    </div>
                    {ev.new_reason && (
                      <div style={{ marginTop: 3 }}>
                        Reason: <strong>{ev.new_reason}</strong>
                      </div>
                    )}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 5 }}>
                    {ev.changed_by} · {ev.changed_at}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Booking Lineage View
  const b = trace.data;
  return (
    <div className="panel tracer-sticky">
      <div className="panel-header">
        <div>
          <div className="panel-sub">
            Booking Lineage · W{b.workshop_id} / S{b.student_id}
          </div>
          <h2 className="panel-title">
            {b.booking_history[0]?.student_name || `Student #${b.student_id}`} in Workshop #{b.workshop_id}
          </h2>
        </div>
        {b.is_deleted ? (
          <span className="badge badge-delete">DELETED (AUDIT RECOVERED)</span>
        ) : (
          <StatusBadge status={b.live_booking?.status} />
        )}
      </div>

      <div className="panel-body stack-gap">
        {b.cause_event ? (
          <div className="causal-diagram">
            <div className="panel-sub" style={{ marginBottom: 8 }}>
              WHY · Causal Justification via Composite FK
            </div>
            <div
              className="causal-node cause-root"
              style={{ cursor: "pointer" }}
              onClick={() => onSelectWorkshop(b.workshop_id)}
              title="Inspect full workshop lineage"
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="mono" style={{ fontWeight: 600 }}>
                  workshop_audit.event_id = #{b.cause_event.event_id}
                </span>
                <span className="badge badge-cancelled">CAUSAL SOURCE</span>
              </div>
              <div style={{ marginTop: 5, fontSize: 13 }}>
                <strong>Workshop:</strong> {b.cause_event.new_title} (#{b.cause_event.workshop_id})
              </div>
              <div style={{ marginTop: 2, fontSize: 13 }}>
                <strong>Reason:</strong> {b.cause_event.new_reason}
              </div>
              <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                Actor: {b.cause_event.changed_by} · {b.cause_event.changed_at}
              </div>
            </div>

            {b.sibling_cascades.length > 0 && (
              <div className="causal-bridge">
                <span className="fk-label">
                  WHERE · {b.sibling_cascades.length} sibling booking(s) share cause_id = #{b.cause_event.event_id}
                </span>
                {b.sibling_cascades.map((sib) => (
                  <div
                    key={sib.event_id}
                    className="causal-node"
                    style={{
                      cursor: "pointer",
                      borderColor: sib.student_id === b.student_id ? "var(--ink)" : undefined,
                    }}
                    onClick={() => onSelectBooking(sib.workshop_id, sib.student_id)}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span>
                        <strong>{sib.student_name}</strong>{" "}
                        <span className="mono">(#{sib.student_id})</span>
                      </span>
                      <span className="mono" style={{ fontSize: 11 }}>
                        audit #{sib.event_id}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="causal-node" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {b.live_booking?.status === "WITHDRAWN" ? (
              <>
                <ShieldAlert size={16} color="var(--ochre)" />
                <span>
                  Student withdrew directly. <span className="mono">cause_id IS NULL</span> (terminal state).
                </span>
              </>
            ) : b.is_deleted ? (
              <>
                <ShieldAlert size={16} color="var(--crimson)" />
                <span>
                  Row deleted from <span className="mono">BOOKINGS</span>; history preserved in{" "}
                  <span className="mono">booking_audit</span>.
                </span>
              </>
            ) : (
              <>
                <CheckCircle2 size={16} color="var(--emerald)" />
                <span>
                  Active booking (<span className="mono">BOOKED</span>); no cancellation cause attached.
                </span>
              </>
            )}
          </div>
        )}

        <div>
          <div className="panel-sub" style={{ marginBottom: 8 }}>
            HOW · Booking State Transitions ({b.booking_history.length} events)
          </div>
          <div className="timeline-list">
            {b.booking_history.map((ev) => (
              <div key={ev.event_id} className="timeline-item">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className="mono" style={{ fontWeight: 600 }}>
                    booking_audit #{ev.event_id}
                  </span>
                  <ActionBadge action={ev.action_type} />
                </div>
                <div style={{ marginTop: 6 }}>
                  <span className="diff-pill">
                    <StatusBadge status={ev.old_status} />
                    <ArrowRight size={11} />
                    <StatusBadge status={ev.new_status} />
                  </span>
                  {ev.new_cause_id && (
                    <span className="mono" style={{ marginLeft: 8, fontSize: 11.5, color: "var(--crimson)" }}>
                      cause_id=#{ev.new_cause_id}
                    </span>
                  )}
                </div>
                <div className="mono" style={{ fontSize: 11, color: "var(--muted)", marginTop: 5 }}>
                  {ev.changed_by} · {ev.changed_at}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
